import {
  DuAnThanhAm,
  HangLuoiNhip,
  HieuUngChuoi,
  LoaiThongSoTuDong,
  MauDaLuu,
  NotNhacMidi,
  RanhAmThanh,
  SuKienAmThanh,
} from '../types/project';
import {
  AssetManifestEntry,
  OPEN_PROJECT_APP_ID,
  OPEN_PROJECT_APP_VERSION,
  OPEN_PROJECT_SCHEMA_VERSION,
  OpenAutomationLaneV2,
  OpenClipV2,
  OpenMidiNoteV2,
  OpenProjectV2,
  OpenTrackV2,
} from '../types/openProjectV2';

export function slugifyProjectName(name: string): string {
  return (
    (name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'du_an_thanh_am'
  );
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string | undefined> {
  try {
    if (!crypto?.subtle?.digest) return undefined;
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const hash = await crypto.subtle.digest('SHA-256', copy);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

export function stripTransientPeaks(duAn: DuAnThanhAm): DuAnThanhAm {
  return {
    ...duAn,
    danh_sach_ranh: duAn.danh_sach_ranh.map((r) => ({
      ...r,
      danh_sach_su_kien: r.danh_sach_su_kien.map((sk) => {
        if (!sk.peaks) return sk;
        const { peaks: _peaks, ...rest } = sk;
        return rest;
      }),
    })),
  };
}

export function collectUsedAudioIds(duAn: DuAnThanhAm): string[] {
  const used = new Set<string>();
  for (const r of duAn.danh_sach_ranh) {
    for (const sk of r.danh_sach_su_kien) {
      if (sk.nguon_am_id) used.add(sk.nguon_am_id);
      sk.lop_am_chong?.forEach((l) => used.add(l.nguon_am_id));
    }
    if (r.ten_tep_dong_bang) used.add(r.ten_tep_dong_bang);
  }
  duAn.luoi_go_nhip.forEach((row) => {
    if (row.nguon_am_id) used.add(row.nguon_am_id);
  });
  return Array.from(used);
}

export function serializeToOpenProjectV2(
  duAn: DuAnThanhAm,
  options?: {
    assetsManifest?: AssetManifestEntry[];
    createdAt?: string;
    description?: string;
  }
): OpenProjectV2 {
  const now = new Date().toISOString();
  const [numStr, denStr] = (duAn.nhip_phach || '4/4').split('/');
  const numerator = parseInt(numStr, 10) || 4;
  const denominator = parseInt(denStr, 10) || 4;

  const tracks: OpenTrackV2[] = [];
  const clips: OpenClipV2[] = [];
  const midiEvents: Record<string, { time_base: 'beat'; notes: OpenMidiNoteV2[] }> = {};
  const automation: OpenAutomationLaneV2[] = [];
  const sends: OpenProjectV2['routing']['sends'] = [];
  const sidechains: OpenProjectV2['routing']['sidechains'] = [];

  for (const r of duAn.danh_sach_ranh) {
    tracks.push({
      track_id: r.id,
      name: r.ten_ranh,
      kind: r.loai_ranh === 'nhom' ? 'group' : r.danh_sach_su_kien.some((s) => s.loai === 'audio') && !r.danh_sach_su_kien.some((s) => s.loai === 'midi') ? 'audio' : 'instrument',
      color: r.mau_sac,
      bus_parent_id: r.ranh_nhom_id ?? null,
      gain_db: r.am_luong_db,
      pan: r.vi_tri_pan,
      mute: r.tat_tieng,
      solo: r.doc_tau,
      record_arm: r.thu_am,
      send_fx_level: r.gui_fx_muc ?? 0,
      frozen: r.da_dong_bang
        ? {
            is_frozen: true,
            freeze_asset_id: r.ten_tep_dong_bang ?? null,
          }
        : undefined,
      instrument: {
        engine: 'builtin:thanh_am_synth',
        params: {
          waveform: r.bo_tong_hop.loai_song,
          adsr: { ...r.bo_tong_hop.adsr },
          filter: { ...r.bo_tong_hop.bo_loc },
        },
      },
      fx_chain: r.hieu_ung_chuoi.thu_tu.map((t) => {
        if (t === 'eq') {
          return {
            type: 'eq',
            enabled: r.hieu_ung_chuoi.eq_bat,
            params: {
              eq_8_dai: [...r.hieu_ung_chuoi.eq_8_dai],
              eq_tham_so: r.hieu_ung_chuoi.eq_tham_so,
              eq_hpf_80: Boolean(r.hieu_ung_chuoi.eq_hpf_80),
            },
          };
        }
        if (t === 'compressor') {
          return {
            type: 'compressor',
            enabled: r.hieu_ung_chuoi.bo_nen_bat,
            params: { ...r.hieu_ung_chuoi.bo_nen },
          };
        }
        if (t === 'reverb') {
          return {
            type: 'reverb',
            enabled: r.hieu_ung_chuoi.khong_gian_bat,
            params: { ...r.hieu_ung_chuoi.khong_gian },
          };
        }
        return {
          type: 'ducking',
          enabled: r.hieu_ung_chuoi.ha_nen_tu_dong.bat,
          params: { ...r.hieu_ung_chuoi.ha_nen_tu_dong },
        };
      }),
      visible_automation_param: r.thong_so_tu_dong_hien_thi,
    });

    if ((r.gui_fx_muc ?? 0) > 0) {
      sends.push({
        from_track_id: r.id,
        to_bus_id: 'bus_fx_shared',
        level: r.gui_fx_muc ?? 0,
        pre_fader: false,
      });
    }

    if (r.hieu_ung_chuoi.ha_nen_tu_dong.bat) {
      sidechains.push({
        target_track_id: r.id,
        source_track_id: r.hieu_ung_chuoi.ha_nen_tu_dong.ranh_chuan_id,
        enabled: true,
        reduction_db: r.hieu_ung_chuoi.ha_nen_tu_dong.muc_giam_db,
        threshold_db: r.hieu_ung_chuoi.ha_nen_tu_dong.nguong_db,
        attack_ms: r.hieu_ung_chuoi.ha_nen_tu_dong.tan_cong_ms,
        release_ms: r.hieu_ung_chuoi.ha_nen_tu_dong.nha_ms,
      });
    }

    // Clip (bỏ trường peaks[] nặng khỏi JSON mở — sẽ tính lại khi nạp)
    for (const sk of r.danh_sach_su_kien) {
      let midiRef: string | null = null;
      if (sk.not_nhac && sk.not_nhac.length > 0) {
        midiRef = `seq_${sk.id}`;
        midiEvents[midiRef] = {
          time_base: 'beat',
          notes: sk.not_nhac.map((n) => ({
            note_id: n.id,
            pitch: n.cao_do_midi,
            start_beat: n.vi_tri_phach,
            length_beat: n.do_dai_phach,
            velocity: n.luc_bam,
            voice: n.voice,
            tie_next: n.tieNext,
            lyric: n.lyric,
          })),
        };
      }

      clips.push({
        clip_id: sk.id,
        track_id: r.id,
        name: sk.ten_su_kien,
        kind: sk.loai,
        start_sec: sk.moc_thoi_gian,
        duration_sec: sk.thoi_luong,
        trim_start_sec: sk.cat_dau,
        gain_db: sk.am_luong_db ?? 0,
        fade_in_sec: sk.noi_cheo_vao,
        fade_out_sec: sk.noi_cheo_ra,
        pitch_semitones: sk.cao_do_ban_cung,
        time_stretch: sk.toc_do_thoi_gian,
        reverse: sk.dao_nguoc,
        asset_id: sk.nguon_am_id ?? null,
        opfs_path: sk.tep_wav_opfs,
        midi_event_ref: midiRef,
        take_group: sk.take_group ?? null,
        color: sk.mau_hien_thi,
        is_pattern: sk.la_pattern_nhip,
        swing_percent: sk.swing_phan_tram,
        pattern_rows: sk.pattern_rows,
        layers: sk.lop_am_chong?.map((l) => ({
          id: l.id,
          name: l.ten_lop,
          asset_id: l.nguon_am_id,
          offset_sec: l.lech_thoi_gian,
          gain: l.am_luong,
        })),
      });
    }

    // Automation lanes
    (['am_luong_db', 'vi_tri_pan', 'do_vang', 'tan_so_cat'] as const).forEach((param) => {
      const pts = r.duong_cong_tu_dong[param];
      if (pts && pts.length > 0) {
        automation.push({
          track_id: r.id,
          parameter: param,
          interpolation: 'linear',
          points: pts.map((p) => ({
            id: p.id,
            time_sec: p.thoi_gian,
            value_norm: p.gia_tri,
          })),
        });
      }
    });
  }

  // Xây manifest mặc định nếu chưa truyền từ bước đóng gói
  const assetsManifest: AssetManifestEntry[] =
    options?.assetsManifest ??
    collectUsedAudioIds(duAn).map((id) => ({
      asset_id: id,
      kind: 'audio',
      original_name: `${id}.wav`,
      relative_path: `assets/${id}.wav`,
      uri_fallback: `opfs://am_thanh/${id}.wav`,
      mime_type: 'audio/wav',
      size_bytes: 0,
      bundled: false,
    }));

  return {
    $schema: 'https://thanhamviet.app/schemas/project-v2.schema.json',
    schema_version: OPEN_PROJECT_SCHEMA_VERSION,
    app_id: OPEN_PROJECT_APP_ID,
    app_version: OPEN_PROJECT_APP_VERSION,
    project_id: duAn.id,
    metadata: {
      title: duAn.ten_du_an,
      description: options?.description || 'Dự án âm thanh tạo bởi Thanh Âm Việt Studio (Local-First)',
      tags: ['thanh-am-viet', 'open-project'],
      created_at: options?.createdAt || duAn.ngay_cap_nhat || now,
      updated_at: now,
      source_extensions: {
        scale_lock: {
          enabled: duAn.khoa_thang_am_bat,
          scale_id: duAn.thang_am_khoa,
        },
        saved_patterns: duAn.mau_da_luu ?? [],
        step_sequencer: duAn.luoi_go_nhip,
      },
    },
    tempo_time_signature: {
      bpm: duAn.nhip_bpm,
      numerator,
      denominator,
      swing_percent: duAn.swing_phan_tram ?? 0,
      ppq: 480,
      sample_rate_hz: 48000,
      duration_sec: duAn.do_dai_giay,
      tempo_map: [{ tick: 0, bpm: duAn.nhip_bpm }],
      markers: duAn.the_danh_dau_sfx.map((m) => ({
        id: m.id,
        label: m.ten_the,
        time_sec: m.moc_thoi_gian,
        note: m.ghi_chu,
      })),
    },
    assets_manifest: assetsManifest,
    tracks,
    clips_or_regions: clips,
    midi_events: midiEvents,
    automation,
    routing: {
      master: {
        gain_db: 0,
        target_lufs: -14,
        true_peak_ceiling_dbtp: -1,
      },
      buses: [
        {
          bus_id: 'bus_fx_shared',
          name: 'Vang / Delay chung',
          kind: 'aux',
          gain_db: 0,
        },
      ],
      sends,
      sidechains,
    },
  };
}

export function deserializeFromOpenProjectV2(doc: OpenProjectV2): Partial<DuAnThanhAm> {
  const num = doc.tempo_time_signature?.numerator || 4;
  const den = doc.tempo_time_signature?.denominator || 4;
  const timeSig: '4/4' | '3/4' | '6/8' =
    num === 3 && den === 4 ? '3/4' : num === 6 && den === 8 ? '6/8' : '4/4';

  const clipsByTrack = new Map<string, SuKienAmThanh[]>();
  for (const c of doc.clips_or_regions || []) {
    const seq = c.midi_event_ref ? doc.midi_events?.[c.midi_event_ref] : undefined;
    const notes: NotNhacMidi[] | undefined = seq?.notes?.map((n) => ({
      id: n.note_id,
      cao_do_midi: n.pitch,
      vi_tri_phach: n.start_beat,
      do_dai_phach: n.length_beat,
      luc_bam: n.velocity,
      voice: n.voice,
      tieNext: n.tie_next,
      lyric: n.lyric,
    }));

    const sk: SuKienAmThanh = {
      id: c.clip_id,
      ten_su_kien: c.name,
      loai: c.kind === 'audio' ? 'audio' : 'midi',
      moc_thoi_gian: c.start_sec,
      thoi_luong: c.duration_sec,
      nguon_am_id: c.asset_id ?? undefined,
      tep_wav_opfs: c.opfs_path,
      cat_dau: c.trim_start_sec ?? 0,
      dao_nguoc: Boolean(c.reverse),
      toc_do_thoi_gian: c.time_stretch ?? 1,
      cao_do_ban_cung: c.pitch_semitones ?? 0,
      noi_cheo_vao: c.fade_in_sec ?? 0,
      noi_cheo_ra: c.fade_out_sec ?? 0,
      am_luong_db: c.gain_db ?? 0,
      la_pattern_nhip: c.is_pattern,
      swing_phan_tram: c.swing_percent,
      pattern_rows: c.pattern_rows as HangLuoiNhip[] | undefined,
      take_group: c.take_group ?? undefined,
      lop_am_chong: c.layers?.map((l) => ({
        id: l.id,
        ten_lop: l.name,
        nguon_am_id: l.asset_id,
        lech_thoi_gian: l.offset_sec,
        am_luong: l.gain,
      })),
      not_nhac: notes,
      mau_hien_thi: c.color,
    };

    const arr = clipsByTrack.get(c.track_id) || [];
    arr.push(sk);
    clipsByTrack.set(c.track_id, arr);
  }

  const autoByTrack = new Map<string, RanhAmThanh['duong_cong_tu_dong']>();
  for (const lane of doc.automation || []) {
    const existing = autoByTrack.get(lane.track_id) || {
      am_luong_db: [],
      vi_tri_pan: [],
      do_vang: [],
      tan_so_cat: [],
    };
    existing[lane.parameter] = lane.points.map((p) => ({
      id: p.id,
      thoi_gian: p.time_sec,
      gia_tri: p.value_norm,
    }));
    autoByTrack.set(lane.track_id, existing);
  }

  const tracks: RanhAmThanh[] = (doc.tracks || []).map((t) => {
    const eqNode = t.fx_chain?.find((fx) => fx.type === 'eq');
    const compNode = t.fx_chain?.find((fx) => fx.type === 'compressor');
    const revNode = t.fx_chain?.find((fx) => fx.type === 'reverb');
    const duckNode = t.fx_chain?.find((fx) => fx.type === 'ducking');

    const instParams = (t.instrument?.params || {}) as Record<string, unknown>;
    const fxOrder = (t.fx_chain?.map((f) => f.type) || ['eq', 'compressor', 'reverb', 'ducking']) as HieuUngChuoi['thu_tu'];

    const eqParams = (eqNode?.params || {}) as Partial<HieuUngChuoi>;
    const compParams = (compNode?.params || {}) as Partial<HieuUngChuoi['bo_nen']>;
    const revParams = (revNode?.params || {}) as Partial<HieuUngChuoi['khong_gian']>;
    const duckParams = (duckNode?.params || {}) as Partial<HieuUngChuoi['ha_nen_tu_dong']>;

    return {
      id: t.track_id,
      ten_ranh: t.name,
      loai_ranh: t.kind === 'group' ? 'nhom' : 'linh_hoat',
      ranh_nhom_id: t.bus_parent_id ?? null,
      mau_sac: t.color || '#FFCD00',
      am_luong_db: t.gain_db ?? 0,
      vi_tri_pan: t.pan ?? 0,
      gui_fx_muc: t.send_fx_level ?? 0,
      tat_tieng: Boolean(t.mute),
      doc_tau: Boolean(t.solo),
      thu_am: Boolean(t.record_arm),
      da_dong_bang: Boolean(t.frozen?.is_frozen),
      ten_tep_dong_bang: t.frozen?.freeze_asset_id ?? undefined,
      hieu_ung_chuoi: {
        thu_tu: fxOrder,
        eq_bat: eqNode ? eqNode.enabled : true,
        eq_8_dai: Array.isArray(eqParams.eq_8_dai) ? eqParams.eq_8_dai : [0, 0, 0, 0, 0, 0, 0, 0],
        eq_tham_so: eqParams.eq_tham_so,
        eq_hpf_80: Boolean(eqParams.eq_hpf_80),
        bo_nen_bat: compNode ? compNode.enabled : false,
        bo_nen: {
          nguong_db: compParams.nguong_db ?? -16,
          ty_le: compParams.ty_le ?? 3,
          tan_cong_ms: compParams.tan_cong_ms ?? 15,
          nha_ms: compParams.nha_ms ?? 120,
        },
        khong_gian_bat: revNode ? revNode.enabled : false,
        khong_gian: {
          moi_truong: revParams.moi_truong ?? 'phong_nho',
          do_vang: revParams.do_vang ?? 0.2,
          do_tre_giay: revParams.do_tre_giay ?? 0.22,
          hoi_tiep_tre: revParams.hoi_tiep_tre ?? 0.2,
        },
        ha_nen_tu_dong: {
          bat: duckNode ? duckNode.enabled : false,
          ranh_chuan_id: duckParams.ranh_chuan_id ?? null,
          muc_giam_db: duckParams.muc_giam_db ?? -8,
          nguong_db: duckParams.nguong_db,
          tan_cong_ms: duckParams.tan_cong_ms,
          nha_ms: duckParams.nha_ms,
        },
      },
      danh_sach_su_kien: clipsByTrack.get(t.track_id) || [],
      duong_cong_tu_dong: autoByTrack.get(t.track_id) || {
        am_luong_db: [],
        vi_tri_pan: [],
        do_vang: [],
        tan_so_cat: [],
      },
      thong_so_tu_dong_hien_thi: (t.visible_automation_param as LoaiThongSoTuDong) ?? null,
      bo_tong_hop: {
        loai_song: (instParams.waveform as RanhAmThanh['bo_tong_hop']['loai_song']) ?? 'triangle',
        adsr: (instParams.adsr as RanhAmThanh['bo_tong_hop']['adsr']) ?? {
          bat_giay: 0.015,
          giam_giay: 0.25,
          ngan_muc: 0.4,
          tat_giay: 0.35,
        },
        bo_loc: (instParams.filter as RanhAmThanh['bo_tong_hop']['bo_loc']) ?? {
          loai: 'lowpass',
          tan_so_cat: 6500,
          cong_huong: 1.2,
        },
      },
    };
  });

  const ext = doc.metadata?.source_extensions;
  return {
    id: doc.project_id || `prj_${Date.now()}`,
    ten_du_an: doc.metadata?.title || 'Dự án mở',
    phien_ban: doc.schema_version || OPEN_PROJECT_SCHEMA_VERSION,
    ngay_cap_nhat: doc.metadata?.updated_at || new Date().toISOString(),
    nhip_bpm: doc.tempo_time_signature?.bpm || 104,
    nhip_phach: timeSig,
    swing_phan_tram: doc.tempo_time_signature?.swing_percent || 0,
    do_dai_giay: doc.tempo_time_signature?.duration_sec || 32,
    thang_am_khoa: ext?.scale_lock?.scale_id || 'tu_do',
    khoa_thang_am_bat: Boolean(ext?.scale_lock?.enabled),
    danh_sach_ranh: tracks,
    the_danh_dau_sfx: (doc.tempo_time_signature?.markers || []).map((m) => ({
      id: m.id,
      ten_the: m.label,
      moc_thoi_gian: m.time_sec,
      ghi_chu: m.note,
    })),
    luoi_go_nhip: (ext?.step_sequencer as HangLuoiNhip[] | undefined) || [],
    mau_da_luu: (ext?.saved_patterns as MauDaLuu[] | undefined) || [],
  };
}
