import { NotNhacMidi } from '../types/project';
import { giaiNenFileZip } from '../storage/zipHelper';

export interface ParsedMusicXmlPart {
  id: string;
  name: string;
  clef: 'sol' | 'fa' | 'treble_8';
  keyFifths: number;
  notes: NotNhacMidi[];
  durationBeats: number;
}

export interface ParsedMusicXmlFile {
  title: string;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  keyFifths: number;
  parts: ParsedMusicXmlPart[];
  warnings: string[];
}

const STEP_TO_PC: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function directChildText(el: Element, tagName: string): string | null {
  for (let i = 0; i < el.children.length; i++) {
    const c = el.children[i];
    if (c.localName === tagName) return c.textContent?.trim() ?? null;
  }
  return null;
}

function directChild(el: Element, tagName: string): Element | null {
  for (let i = 0; i < el.children.length; i++) {
    if (el.children[i].localName === tagName) return el.children[i];
  }
  return null;
}

function directChildren(el: Element, tagName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    if (el.children[i].localName === tagName) out.push(el.children[i]);
  }
  return out;
}

function extractXmlTextFromMxlEntries(
  entries: Array<{ path: string; data: Uint8Array }>
): string {
  const decoder = new TextDecoder('utf-8');
  const container = entries.find((e) =>
    e.path.toLowerCase().endsWith('meta-inf/container.xml')
  );
  if (container) {
    try {
      const xml = decoder.decode(container.data);
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const rootfile = doc.querySelector('rootfile');
      const fullPath = rootfile?.getAttribute('full-path');
      if (fullPath) {
        const target = entries.find(
          (e) => e.path.toLowerCase() === fullPath.toLowerCase()
        );
        if (target) return decoder.decode(target.data);
      }
    } catch {
      // Fallback sang file .xml đầu tiên
    }
  }
  const fallback = entries.find(
    (e) =>
      /\.(xml|musicxml)$/i.test(e.path) &&
      !e.path.toLowerCase().includes('meta-inf/')
  );
  if (!fallback) {
    throw new Error('Không tìm thấy tệp MusicXML bên trong gói .mxl.');
  }
  return decoder.decode(fallback.data);
}

/**
 * Phân tích tệp MusicXML (.musicxml / .xml) hoặc nén (.mxl).
 * Hỗ trợ đa bè (nhiều part -> nhiều track), lời hát tiếng Việt UTF-8,
 * khóa Sol / Sol 8vb / Fa, hóa biểu, dấu hóa, dấu nối (tie) và hợp âm (<chord/>).
 */
export async function phanTichTepMusicXml(file: File): Promise<ParsedMusicXmlFile> {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  const isZip =
    head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;

  let xmlText: string;
  if (isZip || file.name.toLowerCase().endsWith('.mxl')) {
    const entries = await giaiNenFileZip(buf);
    xmlText = extractXmlTextFromMxlEntries(entries);
  } else {
    xmlText = new TextDecoder('utf-8').decode(buf);
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Tệp MusicXML bị lỗi cú pháp XML hoặc không đúng định dạng.');
  }

  const warnings: string[] = [];
  const root = doc.documentElement;
  if (root.localName !== 'score-partwise') {
    throw new Error(
      `Hiện tại chỉ hỗ trợ chuẩn score-partwise (.musicxml/.mxl), tệp này là "${root.localName}".`
    );
  }

  const workEl = directChild(root, 'work');
  const title =
    (workEl && directChildText(workEl, 'work-title')) ||
    directChildText(root, 'movement-title') ||
    file.name.replace(/\.(musicxml|mxl|xml)$/i, '');

  // Đọc tên từng part từ <part-list>
  const partNameMap = new Map<string, string>();
  const partList = directChild(root, 'part-list');
  if (partList) {
    for (const sp of directChildren(partList, 'score-part')) {
      const id = sp.getAttribute('id') || '';
      const name =
        directChildText(sp, 'part-name') ||
        directChildText(sp, 'part-abbreviation') ||
        id ||
        'Bè nhạc';
      partNameMap.set(id, name);
    }
  }

  let globalBpm = 104;
  let bpmFound = false;
  let globalTimeSig: '4/4' | '3/4' | '6/8' = '4/4';
  let timeFound = false;
  let globalKeyFifths = 0;
  let keyFound = false;

  const partEls = directChildren(root, 'part');
  const parts: ParsedMusicXmlPart[] = [];

  for (let pIdx = 0; pIdx < partEls.length; pIdx++) {
    const partEl = partEls[pIdx];
    const partId = partEl.getAttribute('id') || `P${pIdx + 1}`;
    const partName = partNameMap.get(partId) || `Bè ${pIdx + 1}`;

    let divisions = 1;
    let transposeChromatic = 0;
    let clef: 'sol' | 'fa' | 'treble_8' = 'sol';
    let partKeyFifths = 0;
    let cursorBeat = 0;
    let prevChordStartBeat = 0;
    let curDynamicsVel = 0.85;
    let hasRepeatOrEnding = false;

    const notes: NotNhacMidi[] = [];
    // Theo dõi nốt đang nối tie (key: `${midi}_${voice}`)
    const openTies = new Map<string, NotNhacMidi>();

    const measures = directChildren(partEl, 'measure');
    for (const mEl of measures) {
      // Kiểm tra dấu lặp / ending để nhắc người dùng
      for (const bar of directChildren(mEl, 'barline')) {
        if (directChild(bar, 'repeat') || directChild(bar, 'ending')) {
          hasRepeatOrEnding = true;
        }
      }

      const measureStartBeat = cursorBeat;
      let maxBeatInMeasure = cursorBeat;

      for (let i = 0; i < mEl.children.length; i++) {
        const child = mEl.children[i];
        const tag = child.localName;

        if (tag === 'attributes') {
          const divTxt = directChildText(child, 'divisions');
          if (divTxt) divisions = Math.max(1, parseFloat(divTxt) || 1);

          const keyEl = directChild(child, 'key');
          if (keyEl) {
            const fTxt = directChildText(keyEl, 'fifths');
            if (fTxt !== null) {
              partKeyFifths = parseInt(fTxt, 10) || 0;
              if (!keyFound) {
                globalKeyFifths = partKeyFifths;
                keyFound = true;
              }
            }
          }

          const timeEl = directChild(child, 'time');
          if (timeEl && !timeFound) {
            const beats = parseInt(directChildText(timeEl, 'beats') || '4', 10);
            const bt = parseInt(directChildText(timeEl, 'beat-type') || '4', 10);
            if (beats === 3 && bt === 4) globalTimeSig = '3/4';
            else if (beats === 6 && bt === 8) globalTimeSig = '6/8';
            else globalTimeSig = '4/4';
            timeFound = true;
          }

          const clefEl = directChild(child, 'clef');
          if (clefEl) {
            const sign = directChildText(clefEl, 'sign');
            const octChange = parseInt(
              directChildText(clefEl, 'clef-octave-change') || '0',
              10
            );
            if (sign === 'F') clef = 'fa';
            else if (sign === 'G' && octChange < 0) clef = 'treble_8';
            else clef = 'sol';
          }

          const trEl = directChild(child, 'transpose');
          if (trEl) {
            const chr = parseInt(directChildText(trEl, 'chromatic') || '0', 10) || 0;
            const oct = parseInt(directChildText(trEl, 'octave-change') || '0', 10) || 0;
            transposeChromatic = chr + oct * 12;
          }
        } else if (tag === 'direction') {
          const soundEl = directChild(child, 'sound');
          if (soundEl?.getAttribute('tempo') && !bpmFound) {
            const tVal = parseFloat(soundEl.getAttribute('tempo') || '');
            if (Number.isFinite(tVal) && tVal >= 30 && tVal <= 280) {
              globalBpm = Math.round(tVal);
              bpmFound = true;
            }
          }
          const dirType = directChild(child, 'direction-type');
          if (dirType) {
            const metro = directChild(dirType, 'metronome');
            if (metro && !bpmFound) {
              const pm = parseFloat(directChildText(metro, 'per-minute') || '');
              if (Number.isFinite(pm) && pm >= 30 && pm <= 280) {
                globalBpm = Math.round(pm);
                bpmFound = true;
              }
            }
            const dyn = directChild(dirType, 'dynamics');
            if (dyn && dyn.children.length > 0) {
              const dName = dyn.children[0].localName;
              const velMap: Record<string, number> = {
                pp: 0.35,
                p: 0.5,
                mp: 0.65,
                mf: 0.78,
                f: 0.9,
                ff: 1.0,
              };
              if (velMap[dName] !== undefined) curDynamicsVel = velMap[dName];
            }
          }
        } else if (tag === 'backup') {
          const dur = parseFloat(directChildText(child, 'duration') || '0') || 0;
          cursorBeat = Math.max(measureStartBeat, cursorBeat - dur / divisions);
        } else if (tag === 'forward') {
          const dur = parseFloat(directChildText(child, 'duration') || '0') || 0;
          cursorBeat += dur / divisions;
          if (cursorBeat > maxBeatInMeasure) maxBeatInMeasure = cursorBeat;
        } else if (tag === 'note') {
          const isGrace = directChild(child, 'grace') !== null;
          const isChord = directChild(child, 'chord') !== null;
          const isRest = directChild(child, 'rest') !== null;
          const durDiv = parseFloat(directChildText(child, 'duration') || '0') || 0;
          const durBeats = isGrace ? 0 : Math.max(0, durDiv / divisions);

          const startBeat = isChord ? prevChordStartBeat : cursorBeat;

          if (!isRest && !isGrace && durBeats > 0) {
            const pitchEl = directChild(child, 'pitch');
            if (pitchEl) {
              const step = (directChildText(pitchEl, 'step') || 'C').toUpperCase();
              const alter = parseFloat(directChildText(pitchEl, 'alter') || '0') || 0;
              const octave = parseInt(directChildText(pitchEl, 'octave') || '4', 10);
              const pc = STEP_TO_PC[step] ?? 0;
              const rawMidi = (octave + 1) * 12 + pc + Math.round(alter) + transposeChromatic;
              const midi = Math.max(24, Math.min(108, rawMidi));

              const voiceRaw = parseInt(directChildText(child, 'voice') || '1', 10);
              const voice: 1 | 2 = voiceRaw >= 2 ? 2 : 1;

              const lyricEl = directChild(child, 'lyric');
              const lyricText = lyricEl ? directChildText(lyricEl, 'text') || '' : '';

              const tieEls = directChildren(child, 'tie');
              const hasTieStart = tieEls.some((t) => t.getAttribute('type') === 'start');
              const hasTieStop = tieEls.some((t) => t.getAttribute('type') === 'stop');
              const tieKey = `${midi}_${voice}`;

              if (hasTieStop && openTies.has(tieKey)) {
                const prevNote = openTies.get(tieKey)!;
                prevNote.do_dai_phach = Number((prevNote.do_dai_phach + durBeats).toFixed(4));
                if (!hasTieStart) {
                  prevNote.tieNext = false;
                  openTies.delete(tieKey);
                }
              } else {
                const note: NotNhacMidi = {
                  id: `mx_${pIdx}_${notes.length}_${Math.random().toString(36).slice(2, 5)}`,
                  cao_do_midi: midi,
                  vi_tri_phach: Number(startBeat.toFixed(4)),
                  do_dai_phach: Number(Math.max(0.125, durBeats).toFixed(4)),
                  luc_bam: curDynamicsVel,
                  voice,
                  ...(lyricText ? { lyric: lyricText } : {}),
                  ...(hasTieStart ? { tieNext: true } : {}),
                };
                notes.push(note);
                if (hasTieStart) {
                  openTies.set(tieKey, note);
                }
              }
            }
          }

          if (!isChord && !isGrace) {
            prevChordStartBeat = cursorBeat;
            cursorBeat += durBeats;
            if (cursorBeat > maxBeatInMeasure) maxBeatInMeasure = cursorBeat;
          }
        }
      }

      cursorBeat = maxBeatInMeasure;
    }

    if (hasRepeatOrEnding && pIdx === 0) {
      warnings.push(
        'Tệp có dấu lặp / khung kết 1-2; bản nhập giữ nguyên trình tự tuyến tính theo ô nhịp để dễ đối chiếu với PDF.'
      );
    }

    const durationBeats = notes.reduce(
      (mx, n) => Math.max(mx, n.vi_tri_phach + n.do_dai_phach),
      cursorBeat
    );

    parts.push({
      id: partId,
      name: partName,
      clef,
      keyFifths: partKeyFifths,
      notes,
      durationBeats: Number(durationBeats.toFixed(3)),
    });
  }

  if (parts.length === 0) {
    throw new Error('Không tìm thấy bè nhạc (<part>) nào trong tệp MusicXML.');
  }

  return {
    title,
    bpm: Math.max(40, Math.min(220, globalBpm)),
    timeSignature: globalTimeSig,
    keyFifths: globalKeyFifths,
    parts,
    warnings,
  };
}
