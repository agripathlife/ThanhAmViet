import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Layers,
  Search,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';

interface HelpGuideModalProps {
  onClose: () => void;
}

type GuideTab = 'bat_dau' | 'giao_dien' | 'tu_dien' | 'cong_thuc';
type TermCategory = 'tat_ca' | 'co_ban' | 'phoi_khi' | 'hieu_ung' | 'xuat_ban';

interface GlossaryItem {
  id: string;
  thuat_ngu: string;
  nhom: Exclude<TermCategory, 'tat_ca'>;
  hieu_don_gian: string;
  chi_tiet: string;
  meo_thuc_hanh: string;
}

const TU_DIEN_AM_THANH: GlossaryItem[] = [
  {
    id: 'db',
    thuat_ngu: 'Âm lượng (dB — Decibel)',
    nhom: 'co_ban',
    hieu_don_gian: 'Đơn vị đo độ to/nhỏ của âm thanh, giống như vạch số trên nút vặn loa.',
    chi_tiet:
      'Trong phòng thu kỹ thuật số, mức 0 dB là ngưỡng trần tối đa trước khi âm thanh bị rè (vỡ tiếng). Vì vậy các thanh kéo thường nằm ở mức âm (ví dụ: -6 dB, -12 dB) để chừa khoảng trống an toàn cho nhiều âm thanh cộng lại với nhau.',
    meo_thuc_hanh:
      'Giữ giọng nói (Lời thoại) quanh mức 0 dB đến -3 dB, còn nhạc nền đặt ở mức -10 dB đến -18 dB để giọng đọc luôn rõ ràng.',
  },
  {
    id: 'bpm_nhip',
    thuat_ngu: 'BPM & Nhịp phách (4/4, 3/4, 6/8)',
    nhom: 'co_ban',
    hieu_don_gian: 'Tốc độ nhanh/chậm của bản nhạc (số nhịp đập trong 1 phút) và cách đếm nhịp.',
    chi_tiet:
      'BPM càng lớn thì nhạc càng dồn dập (80 BPM: chậm rãi thư giãn; 120 BPM: sôi động). Nhịp 4/4 nghĩa là mỗi ô nhịp đếm 1-2-3-4 đều đặn (phổ biến nhất); 3/4 là điệu Valse (1-2-3); 6/8 mang cảm giác dập dìu.',
    meo_thuc_hanh:
      'Dùng 75–90 BPM cho nhạc thiền hoặc kể chuyện Lo-Fi, và 100–128 BPM cho video hành động có trống gõ.',
  },
  {
    id: 'ranh_nhom',
    thuat_ngu: 'Rãnh (Track) & Rãnh Nhóm (Group/Bus Track)',
    nhom: 'co_ban',
    hieu_don_gian: 'Rãnh là từng hàng ngang chứa âm thanh; Rãnh Nhóm là "thư mục gộp" nhiều rãnh lại để chỉnh chung.',
    chi_tiet:
      'Mỗi rãnh trong Thanh Âm Việt rất linh hoạt: chứa được cả file ghi âm, mẫu âm thanh (Sample) lẫn nốt nhạc MIDI. Khi bạn có 4 âm thanh tiếng nổ khác nhau, thay vì chỉnh từng cái, hãy gom tất cả vào 1 Rãnh Nhóm (ví dụ: Hieu_Ung_No) để kéo 1 cần gạt là to/nhỏ cả cụm.',
    meo_thuc_hanh:
      'Trong Bàn trộn bên dưới, bấm vào ô chọn phía trên tên rãnh để gán rãnh đó đi qua một Rãnh Nhóm Bus.',
  },
  {
    id: 'waveform',
    thuat_ngu: 'Dạng sóng (Waveform) & Kim phát (Playhead)',
    nhom: 'co_ban',
    hieu_don_gian: 'Hình vẽ nhấp nhô của âm thanh theo thời gian và vạch dọc màu vàng chỉ vị trí đang phát.',
    chi_tiet:
      'Chỗ nào sóng phình to cao là đoạn âm thanh to; chỗ nào thẳng tắp là khoảng lặng. Bấm vào thước thời gian phía trên để dời Kim phát tới đúng giây bạn muốn nghe hoặc cắt.',
    meo_thuc_hanh:
      'Nhấn phím Space trên bàn phím để Phát/Tạm dừng nhanh tại vị trí kim phát hiện tại.',
  },
  {
    id: 'crossfade',
    thuat_ngu: 'Nối chéo (Crossfade) & Cắt ghép trực tiếp',
    nhom: 'phoi_khi',
    hieu_don_gian: 'Làm âm thanh nhỏ dần ở đầu/cuối để khi cắt hoặc ghép hai đoạn không bị tiếng "tạch" giật cục.',
    chi_tiet:
      'Nếu bạn cắt đột ngột giữa lúc sóng âm đang rung, loa sẽ phát ra tiếng lách tách khó chịu. Nối chéo (Fade-in / Fade-out) tạo một đoạn dốc mượt mà giúp đoạn cắt êm tai như tự nhiên.',
    meo_thuc_hanh:
      'Chọn khối âm thanh trên Dòng thời gian, bấm "Cắt" tại kim phát rồi đặt "Nối chéo" khoảng 0.03s – 0.15s.',
  },
  {
    id: 'time_pitch',
    thuat_ngu: 'Co dãn thời gian (Time-stretch) & Cao độ (Pitch-shift)',
    nhom: 'phoi_khi',
    hieu_don_gian: 'Tăng/giảm tốc độ chạy của âm thanh và làm giọng trầm xuống hoặc thanh lên.',
    chi_tiet:
      'Tốc độ 1.0x là bình thường, 0.5x là chậm một nửa, 2.0x là nhanh gấp đôi. Cao độ tính bằng bán cung (semitone, ký hiệu st): số âm (-4 st) làm tiếng trầm uy lực hơn, số dương (+4 st) làm tiếng cao thanh hơn.',
    meo_thuc_hanh:
      'Muốn tiếng nổ hoặc tiếng bước chân nghe khổng lồ hơn? Hãy giảm Cao độ xuống -3 đến -6 st.',
  },
  {
    id: 'smart_layering',
    thuat_ngu: 'Xếp lớp Thông minh & Căn chỉnh Transient',
    nhom: 'phoi_khi',
    hieu_don_gian: 'Chồng nhiều âm thanh lên nhau thành một khối dày và canh điểm va đập đầu tiên khớp nhau.',
    chi_tiet:
      '"Transient" là khoảnh khắc bùng nổ đầu tiên của một tiếng động (như lúc dùi trống chạm mặt trống). Khi xếp 2–3 hiệu ứng (ví dụ: tiếng vút gió + tiếng nổ trầm + tiếng kim loại), nút "Căn Transient" sẽ tự động đưa các điểm khởi phát về khớp nhau để tạo lực đánh điện ảnh.',
    meo_thuc_hanh:
      'Chọn một khối âm trên Dòng thời gian, sau đó bấm biểu tượng Xếp lớp (hai hình thoi chồng nhau) ở Kho Mẫu Âm.',
  },
  {
    id: 'scale_lock',
    thuat_ngu: 'Khóa Thang Âm (Scale Lock) & Ngũ Cung',
    nhom: 'phoi_khi',
    hieu_don_gian: 'Chế độ "trợ lý nhạc lý" tự động làm sáng các nốt đúng tông, giúp người mới bấm không bao giờ bị lạc điệu.',
    chi_tiet:
      'Một bản nhạc thường chỉ dùng 5 đến 7 nốt hài hòa trong 12 phím đàn. Khi bật Khóa Thang Âm (ví dụ chọn Ngũ cung Á Đông gồm 5 nốt Hò - Xự - Xang - Xê - Cống), mọi cú nhấp chuột hay chạm phím cảm ứng đều tự động nắn vào đúng nốt thuận tai.',
    meo_thuc_hanh:
      'Mở tab "Khung Phím Nhạc", bật "Khóa Thang Âm" và chọn "Ngũ cung Á Đông" để gõ giai điệu dân tộc chuẩn 100%.',
  },
  {
    id: 'synth_adsr',
    thuat_ngu: 'Bộ Tổng Hợp Sóng (Synth) & Đường bao ADSR',
    nhom: 'phoi_khi',
    hieu_don_gian: 'Tự tạo ra âm thanh từ các dạng sóng điện tử và nắn hình dáng độ ngân của tiếng đàn.',
    chi_tiet:
      'Sóng Sin êm mượt (như sáo); Sóng Tam giác ấm; Sóng Vuông và Răng cưa dày, sắc (hợp nhạc điện tử); Nhiễu trắng/hồng dùng giả lập tiếng gió, mưa, hơi thở. Bốn thông số ADSR kiểm soát vòng đời nốt nhạc: Độ bật (Attack: tiếng lên nhanh hay từ từ), Độ giảm (Decay: tụt xuống sau đỉnh), Độ ngân (Sustain: giữ mức vang khi còn giữ phím), Độ tắt (Release: dư âm sau khi buông tay).',
    meo_thuc_hanh:
      'Tăng Độ bật (Attack) lên 0.3s và Độ tắt (Release) lên 0.8s để biến tiếng đàn khô thành lớp nền Pad bay bổng.',
  },
  {
    id: 'filter_cutoff',
    thuat_ngu: 'Bộ Lọc Tần Số (Filter Cutoff & Cộng hưởng Q)',
    nhom: 'hieu_ung',
    hieu_don_gian: 'Cánh cửa chặn bớt phần âm chói (Lọc trầm) hoặc chặn bớt phần âm ồm (Lọc cao).',
    chi_tiet:
      'Lọc trầm (Lowpass) chỉ cho âm trầm đi qua và cắt bỏ âm cao — nghe như âm thanh phát ra từ phòng bên cạnh. Lọc cao (Highpass) cắt bỏ tiếng ù trầm dưới 100 Hz để giọng nói sạch sẽ. Cộng hưởng (Q) nhấn nhá âm thanh ngay tại điểm cắt.',
    meo_thuc_hanh:
      'Dùng đường cong Tự động hóa "Tần số cắt" kéo tăng dần từ 300 Hz lên 12,000 Hz để tạo hiệu ứng mở màn đầy kịch tính.',
  },
  {
    id: 'eq_spectrum',
    thuat_ngu: 'EQ 8 Dải & Biểu Đồ Phổ Tần Số',
    nhom: 'hieu_ung',
    hieu_don_gian: 'Bộ chỉnh tăng/giảm độ dày (trầm), độ rõ (trung) và độ sáng (cao) của âm thanh.',
    chi_tiet:
      'Âm thanh gồm các dải tần từ 60 Hz (siêu trầm, tiếng trống kick) → 150–400 Hz (độ ấm hoặc ồm) → 1 kHz–2.4 kHz (độ rõ giọng nói) → 6 kHz–16 kHz (độ leng keng, hơi thở). Biểu đồ phổ thời gian thực giúp bạn nhìn thấy chỗ nào giọng nói và nhạc nền đang "đè" lên nhau để hạ bớt phần nhạc ở vùng 1–2.4 kHz.',
    meo_thuc_hanh:
      'Nếu giọng thu bị ồm, hãy kéo giảm nhẹ cột 150 Hz xuống -3 dB và nhích nhẹ cột 2.4 kHz lên +2 dB.',
  },
  {
    id: 'compressor',
    thuat_ngu: 'Bộ Nén Độ Động (Compressor / Limiter)',
    nhom: 'hieu_ung',
    hieu_don_gian: 'Người giữ mức âm lượng ổn định: tự động đè nhỏ chỗ hét quá to và nâng đều chỗ nói nhỏ.',
    chi_tiet:
      'Ngưỡng nén (Threshold) là mức dB bắt đầu can thiệp (ví dụ -20 dB). Tỷ lệ nén (Ratio, ví dụ 4:1) quyết định độ mạnh khi ép âm thanh vượt ngưỡng. Nhờ Compressor, giọng đọc video giữ được âm lượng đều tăm tắp từ đầu đến cuối mà không bị vỡ tiếng.',
    meo_thuc_hanh:
      'Chọn rãnh Lời thoại rồi bấm nút "Chuẩn Giọng Nói" trong tab Nén Độ Động để áp dụng thông số tối ưu ngay.',
  },
  {
    id: 'reverb_delay',
    thuat_ngu: 'Không Gian (Reverb & Delay)',
    nhom: 'hieu_ung',
    hieu_don_gian: 'Reverb tạo độ vang dội của căn phòng/hang động; Delay tạo tiếng vọng lặp lại (alô... alô...).',
    chi_tiet:
      'Âm thanh thu mộc trong phòng kín thường hơi khô. Thêm một chút Reverb (Phòng nhỏ, Rừng sâu, Hang động, Vũ trụ) giúp nhạc cụ và hiệu ứng hòa quyện tự nhiên như đang ở cùng một không gian thật.',
    meo_thuc_hanh:
      'Với lời thoại bình thường chỉ nên để Độ vang (Mix) dưới 15%. Dùng "Hang động" 40–60% cho cảnh hồi tưởng hoặc nội tâm nhân vật.',
  },
  {
    id: 'auto_ducking',
    thuat_ngu: 'Hạ Nền Tự Động (Auto-Ducking / Sidechain)',
    nhom: 'hieu_ung',
    hieu_don_gian: 'Kỹ thuật tự động làm nhạc nền nhỏ xuống mỗi khi có người nói, dứt câu nhạc lại to lên.',
    chi_tiet:
      'Thay vì phải ngồi vẽ tay hàng chục điểm giảm âm lượng mỗi khi nhân vật cất tiếng, Auto-Ducking lắng nghe rãnh Lời thoại làm chuẩn. Hễ rãnh Lời thoại phát tiếng, nhạc nền lập tức hạ xuống đúng số dB bạn chọn (ví dụ -9 dB).',
    meo_thuc_hanh:
      'Chọn rãnh Nhạc Nền → Bàn trộn bên dưới → Tab "Hạ Nền Tự Động" → Chọn rãnh Lời Thoại làm chuẩn.',
  },
  {
    id: 'automation',
    thuat_ngu: 'Đường Cong Tự Động Hóa (Automation Lane)',
    nhom: 'phoi_khi',
    hieu_don_gian: 'Vẽ đường lên xuống theo thời gian để phần mềm tự động xoay nút thay cho tay bạn.',
    chi_tiet:
      'Bấm nút "Tự động" trên đầu mỗi rãnh để mở làn vẽ đường cong cho: Âm lượng (fade to/nhỏ), Vị trí Trái–Phải (Pan: tiếng xe chạy từ loa trái sang loa phải), Độ vang (Reverb), hoặc Tần số cắt (Filter).',
    meo_thuc_hanh:
      'Nhấp chuột vào làn Tự động để thêm điểm neo, nhấp trực tiếp vào điểm vàng nếu muốn xóa điểm đó.',
  },
  {
    id: 'lufs_export',
    thuat_ngu: 'Chuẩn -14 LUFS & waveform_peaks.json',
    nhom: 'xuat_ban',
    hieu_don_gian: 'Chuẩn độ to âm thanh quốc tế của YouTube/TikTok và file dữ liệu giúp phụ đề nhún nhảy theo nhạc.',
    chi_tiet:
      'LUFS đo cảm nhận độ to thực tế của tai người. Nếu xuất quá nhỏ người xem phải tăng hết cỡ loa; nếu xuất quá to YouTube sẽ tự ép nhỏ lại làm méo tiếng. Thanh Âm Việt tự động đo và chuẩn hóa bản phối về đúng -14.0 LUFS ở chất lượng 24-bit / 48kHz WAV, đồng thời xuất kèm tệp waveform_peaks.json chứa biên độ sóng 30 khung hình/giây.',
    meo_thuc_hanh:
      'Bấm nút "Xuất WAV" ở góc trên bên phải để Render ngoại tuyến và tải trọn bộ 3 tệp phục vụ dựng video.',
  },
  {
    id: 'opfs_idb',
    thuat_ngu: 'OPFS & IndexedDB (Local-First · Zero-Server)',
    nhom: 'xuat_ban',
    hieu_don_gian: 'Công nghệ lưu file âm thanh nặng và dự án ngay trên ổ cứng máy bạn, không gửi lên máy chủ nào.',
    chi_tiet:
      'OPFS (Origin Private File System) cho phép trình duyệt đọc/ghi trực tiếp file WAV lớn vào bộ nhớ máy tính/điện thoại mà không gây giật lag hay tốn RAM. IndexedDB lưu toàn bộ cấu trúc dự án (du_an.json) và lịch sử Hoàn tác/Làm lại để khi bạn tắt tab mở lại, mọi thứ vẫn còn nguyên vẹn dù không có mạng.',
    meo_thuc_hanh:
      'Nhìn góc trên bên phải thanh công cụ để theo dõi dung lượng bộ nhớ OPFS thực tế đã dùng.',
  },
];

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<GuideTab>('bat_dau');
  const [tuKhoa, setTuKhoa] = useState('');
  const [nhomLoc, setNhomLoc] = useState<TermCategory>('tat_ca');

  const danhSachTuDienLoc = useMemo(() => {
    const q = tuKhoa.trim().toLowerCase();
    return TU_DIEN_AM_THANH.filter((item) => {
      if (nhomLoc !== 'tat_ca' && item.nhom !== nhomLoc) return false;
      if (
        q &&
        !item.thuat_ngu.toLowerCase().includes(q) &&
        !item.hieu_don_gian.toLowerCase().includes(q) &&
        !item.chi_tiet.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tuKhoa, nhomLoc]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 md:p-6 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl h-[88vh] flex flex-col rounded-xl border border-[#282E3B] bg-[#12151C] text-[#ECEFF4] overflow-hidden"
      >
        {/* Tiêu đề & Nút đóng */}
        <div className="flex items-center justify-between gap-3 px-4 md:px-6 py-3.5 border-b border-[#232834] bg-[#161A23] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/B__bi_u_t__ng_Thanh__m_Vi_t_r_c_r__e2c119d0.png`}
              alt="Logo Thanh Âm Việt"
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm md:text-base font-semibold font-display text-slate-100 truncate">
                Cẩm Nang Thanh Âm Việt & Từ Điển Âm Thanh Cho Người Mới
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Giải thích chi tiết từng nút bấm và mọi khái niệm phòng thu bằng ngôn ngữ đời thường dễ hiểu
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#232938] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thanh chuyển 4 mục hướng dẫn */}
        <div className="flex items-center gap-1.5 px-4 md:px-6 py-2.5 border-b border-[#232834] bg-[#0F1218] overflow-x-auto shrink-0">
          {(
            [
              { id: 'bat_dau', label: '01. Bắt Đầu Nhanh (5 Bước)', icon: Compass },
              { id: 'giao_dien', label: '02. Giải Thích Giao Diện', icon: Layers },
              { id: 'tu_dien', label: '03. Từ Điển Âm Thanh (17 Khái Niệm)', icon: BookOpen },
              { id: 'cong_thuc', label: '04. Công Thức Phối Âm Mẫu', icon: Sparkles },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#171B24] text-slate-300 hover:bg-[#1F2533] border border-[#252A36]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Nội dung chính có cuộn */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
          {tab === 'bat_dau' && (
            <div className="space-y-6">
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 space-y-1.5">
                <h3 className="text-sm font-semibold text-amber-300 font-display">
                  Chưa từng dùng phần mềm làm nhạc bao giờ? Bạn chỉ cần hiểu 1 điều:
                </h3>
                <p className="text-xs md:text-sm text-slate-200 leading-relaxed">
                  Hãy tưởng tượng Thanh Âm Việt giống như <strong>cuốn vở có nhiều dòng kẻ ngang</strong> (gọi là <strong>Rãnh</strong>). Dòng 1 chứa giọng nói của bạn, dòng 2 chứa nhạc nền, dòng 3 chứa tiếng nổ hay tiếng chuông. Khi bạn bấm nút <strong>Phát (Space)</strong>, vạch vàng chạy từ trái sang phải và phát tất cả các dòng cùng lúc!
                </p>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-100 font-display">
                  Quy trình 5 bước hoàn chỉnh một bản âm thanh video hoặc nhạc nền
                </h3>

                {[
                  {
                    buoc: 'Bước 1',
                    tieu_de: 'Nghe thử & Đưa âm thanh vào Dòng thời gian',
                    chi_tiet:
                      'Ở cột Kho Mẫu Âm bên trái (hoặc thẻ Xếp Nhịp trên điện thoại), bấm nút Tam giác để nghe thử các nhạc cụ dân tộc, nhạc nền hoặc hiệu ứng. Ưng ý âm thanh nào, bấm dấu "+" hoặc kéo thả thẳng vào hàng mong muốn trên Dòng thời gian.',
                  },
                  {
                    buoc: 'Bước 2',
                    tieu_de: 'Thu giọng nói trực tiếp hoặc Nhập Kịch Bản JSON',
                    chi_tiet:
                      'Nếu làm video thuyết minh, bấm biểu tượng Micro màu đỏ trên rãnh "Lời Thoại Chính" để thu âm chất lượng mộc (tắt hoàn toàn bộ lọc méo tiếng của trình duyệt). Hoặc bấm "Nhập Kịch Bản" ở thanh trên cùng để tự động rải lời thoại và thẻ đánh dấu SFX theo đúng giây.',
                  },
                  {
                    buoc: 'Bước 3',
                    tieu_de: 'Cắt ghép, Xếp lớp & Tạo giai điệu chuẩn nhạc lý',
                    chi_tiet:
                      'Bấm vào một khối âm thanh để cắt đôi tại vị trí kim phát, đảo ngược sóng âm, đổi tốc độ hay cao độ. Nếu muốn tự viết giai điệu, chuyển sang tab "Khung Phím Nhạc", bật "Khóa Thang Âm (Ngũ cung Á Đông)" rồi bấm thử — mọi nốt đều hài hòa mà không cần học nhạc lý.',
                  },
                  {
                    buoc: 'Bước 4',
                    tieu_de: 'Cân bằng âm lượng & Bật Tự động hạ nhạc nền',
                    chi_tiet:
                      'Ở khung Bàn Trộn bên dưới, kéo thanh trượt âm lượng cho từng rãnh. Vào tab "Hạ Nền Tự Động" của rãnh Nhạc Nền, chọn rãnh Lời Thoại làm chuẩn — hễ có người nói là nhạc tự nhỏ xuống, dứt câu lại đẩy lên mượt mà.',
                  },
                  {
                    buoc: 'Bước 5',
                    tieu_de: 'Xuất file WAV 24-bit chuẩn YouTube (-14 LUFS)',
                    chi_tiet:
                      'Bấm nút "Xuất WAV" màu vàng ở góc trên bên phải. Hệ thống sẽ ghép tất cả rãnh ngoại tuyến, tự động cân chỉnh độ to chuẩn -14.0 LUFS và cho phép tải xuống file .WAV kèm tệp waveform_peaks.json dùng cho hiệu ứng chữ nhảy theo nhạc.',
                  },
                ].map((step) => (
                  <div
                    key={step.buoc}
                    className="rounded-lg border border-[#232834] bg-[#151922] p-4 flex flex-col sm:flex-row sm:items-start gap-3"
                  >
                    <span className="font-mono-tabular text-xs font-semibold text-amber-400 shrink-0 w-16 pt-0.5">
                      {step.buoc}
                    </span>
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-slate-100">{step.tieu_de}</h4>
                      <p className="text-xs text-slate-300 leading-relaxed">{step.chi_tiet}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Phím tắt & Thao tác cảm ứng */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-200">Phím tắt nhanh trên Máy tính (PC)</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    <li className="flex justify-between gap-2">
                      <span>Phát / Tạm dừng tại kim phát</span>
                      <span className="font-mono-tabular text-amber-300">Space</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Cắt clip đang chọn tại kim phát</span>
                      <span className="font-mono-tabular text-amber-300">S</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Xóa clip đang chọn</span>
                      <span className="font-mono-tabular text-amber-300">Delete</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Hoàn tác / Làm lại bước vừa làm</span>
                      <span className="font-mono-tabular text-amber-300">Ctrl + Z / Y</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Zoom dòng thời gian tại kim phát</span>
                      <span className="font-mono-tabular text-amber-300">Ctrl + Cuộn chuột</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Menu ngữ cảnh (Rãnh / Clip / Mixer)</span>
                      <span className="font-mono-tabular text-amber-300">Chuột phải</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Chơi nốt trên Khung Phím Nhạc</span>
                      <span className="font-mono-tabular text-amber-300">Phím A – L</span>
                    </li>
                  </ul>
                </div>

                <div className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-200">Thao tác chạm trên Điện thoại</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    <li className="flex justify-between gap-2">
                      <span>Chuyển qua lại 4 màn hình làm việc</span>
                      <span className="font-mono-tabular text-sky-300">Vuốt trái / phải</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Phóng to / Thu nhỏ dạng sóng</span>
                      <span className="font-mono-tabular text-sky-300">Chụm / Mở 2 ngón</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Mở menu Cắt / Đảo ngược / Xóa</span>
                      <span className="font-mono-tabular text-sky-300">Nhấn giữ khối âm</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span>Chạy ngoại tuyến như App gốc</span>
                      <span className="font-mono-tabular text-sky-300">Bấm nút Cài App</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {tab === 'giao_dien' && (
            <div className="space-y-4">
              <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                Trên máy tính, giao diện được chia thành <strong>Thanh Menu Tệp/Chỉnh sửa/Rãnh/Hiển thị + 4 vùng phòng thu</strong> (có thể kéo đường viền giữa các vùng để mở rộng hoặc thu gọn). Trên điện thoại, 4 vùng này tự động chuyển thành <strong>4 thẻ chạm lớn</strong> ở cạnh dưới màn hình.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2">
                  <h4 className="text-sm font-semibold text-amber-300">1. Thanh Menu & Điều Khiển Trên Cùng</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    <li><strong>Menu Tệp / Chỉnh sửa / Rãnh / Hiển thị:</strong> Lưu/mở <code>du_an.json</code>, nhập/xuất tệp MIDI chuẩn <strong>(.mid / SMF)</strong>, xuất WAV / MP3 / Stems .zip, thêm/xóa rãnh và bật/tắt bám lưới.</li>
                    <li><strong>Phát / Dừng / Lặp / Micro:</strong> Điều khiển phát nhạc và thu âm trực tiếp không qua bộ lọc nhiễu.</li>
                    <li><strong>BPM & Nhịp phách (4/4):</strong> Quy định tốc độ nhanh chậm cho Dòng thời gian, Lưới gõ nhịp và Khung phím nhạc.</li>
                    <li><strong>OPFS / AudioWorklet:</strong> Báo dung lượng file âm thanh đang lưu trên máy bạn và độ trễ xử lý âm thanh thực tế.</li>
                  </ul>
                </div>

                <div className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2">
                  <h4 className="text-sm font-semibold text-amber-300">2. Kho Mẫu Âm & Bộ Tổng Hợp (Bên trái)</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    <li><strong>Kho Mẫu Âm:</strong> Chứa sẵn bộ âm thanh Core Pack & Gói mở rộng OPFS hoạt động 100% không cần mạng, tự cảnh báo nếu tệp quá lớn (&gt;35 MB).</li>
                    <li><strong>Lưu ý VST3 / AU / CLAP & SoundFont (.sf2 / .nki):</strong> Trình duyệt PWA không nạp trực tiếp plugin hệ điều hành. Hãy xuất các âm thanh từ DAW máy tính sang <strong>WAV/OGG/FLAC</strong> hoặc <strong>.mid</strong> để nạp vào Kho OPFS.</li>
                    <li><strong>Bộ Tổng Hợp (Synth):</strong> Có sẵn Preset (Đàn Tranh, Sáo Trúc, Sub Bass...), đồ thị ADSR trực tiếp, nút Cộng hưởng Q và lưu preset vào Kho Âm.</li>
                  </ul>
                </div>

                <div className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2">
                  <h4 className="text-sm font-semibold text-amber-300">3. Khu Vực Sáng Tạo Trung Tâm (3 Thẻ)</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    <li><strong>Dòng Thời Gian:</strong> Kéo dọc nhãn <em>dB</em> (hoặc bấm để mở thanh trượt & nút <em>0.0 dB</em>) chỉnh Clip Gain trực tiếp, kéo 2 chấm vàng góc trên để Fade In/Out, nhấp đúp clip để mở trình sửa nốt/nhịp, hoặc chuột phải rãnh để <strong>Đóng băng WAV OPFS</strong> / <strong>Ghép Take (Comping)</strong>.</li>
                    <li><strong>Khung Phím Nhạc:</strong> Soạn nốt MIDI, hỗ trợ chữ ngũ cung Hò-Xự-Xang-Xê-Cống, bàn phím A–L và nút <strong>Nhập / Xuất .mid</strong> trực tiếp.</li>
                    <li><strong>Lưới Gõ Nhịp & Automation:</strong> Hỗ trợ 8/16/32 bước cho cả Lưới tổng lẫn Clip Pattern; đường cong Tự động hóa hỗ trợ kéo điểm mượt và nút <strong>Chép / Dán</strong> giữa các rãnh.</li>
                  </ul>
                </div>

                <div className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2">
                  <h4 className="text-sm font-semibold text-amber-300">4. Bàn Trộn & Chuỗi Hiệu Ứng DSP (Cạnh dưới)</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    <li><strong>Bàn Trộn (Mixer):</strong> Hiển thị VU từng rãnh + Master Bus, nhấp đúp fader/pan để đặt lại 0 dB / Giữa, chuột phải để Đóng băng rãnh hoặc đặt lại DSP.</li>
                    <li><strong>Parametric EQ & Sidechain RMS:</strong> Kéo thả 8 điểm EQ, lọc trầm HPF 80Hz, và bộ <strong>Hạ Nền Tự Động</strong> đọc năng lượng RMS thực tế từ rãnh lẻ hoặc Bus nhóm với đầy đủ Ngưỡng, Tấn công và Nhả nén.</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {tab === 'tu_dien' && (
            <div className="space-y-4">
              {/* Tìm kiếm & Lọc nhóm thuật ngữ */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tuKhoa}
                    onChange={(e) => setTuKhoa(e.target.value)}
                    placeholder="Tìm khái niệm (ví dụ: EQ, dB, LUFS, Compressor, Ngũ cung...)"
                    className="w-full rounded-lg border border-[#282E3B] bg-[#0C0E12] pl-9 pr-3 py-2 text-xs md:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'tat_ca', label: 'Tất cả' },
                      { id: 'co_ban', label: 'Cơ bản' },
                      { id: 'phoi_khi', label: 'Phối khí' },
                      { id: 'hieu_ung', label: 'Hiệu ứng DSP' },
                      { id: 'xuat_ban', label: 'Xuất bản' },
                    ] as Array<{ id: TermCategory; label: string }>
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setNhomLoc(cat.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        nhomLoc === cat.id
                          ? 'bg-[#252B3B] text-amber-300 border border-amber-500/40'
                          : 'bg-[#171B24] text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {danhSachTuDienLoc.length === 0 ? (
                <div className="rounded-lg border border-[#232834] bg-[#151922] p-8 text-center text-xs text-slate-400">
                  Không tìm thấy thuật ngữ phù hợp với từ khóa "{tuKhoa}".
                </div>
              ) : (
                <div className="space-y-3">
                  {danhSachTuDienLoc.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-amber-300 font-display">
                          {item.thuat_ngu}
                        </h4>
                        <span className="text-[11px] text-slate-400">
                          {item.nhom === 'co_ban'
                            ? 'Kiến thức nền tảng'
                            : item.nhom === 'phoi_khi'
                            ? 'Dàn dựng & Nhạc lý'
                            : item.nhom === 'hieu_ung'
                            ? 'Xử lý âm thanh DSP'
                            : 'Lưu trữ & Xuất bản'}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-slate-100 leading-relaxed">
                        Hiểu đơn giản: {item.hieu_don_gian}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">{item.chi_tiet}</p>
                      <div className="pt-1.5 border-t border-[#202531] text-xs text-emerald-300/95 leading-relaxed">
                        <strong>Mẹo áp dụng ngay:</strong> {item.meo_thuc_hanh}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'cong_thuc' && (
            <div className="space-y-4">
              <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                Dưới đây là 4 công thức thiết lập sẵn dành cho người mới. Bạn chỉ cần làm theo đúng các con số gợi ý là bản phối sẽ sạch, rõ và chuyên nghiệp ngay lập tức:
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  {
                    tieu_de: '1. Làm Video Kể Chuyện / Thuyết Minh YouTube',
                    nhac_cu: 'Lời thoại + Nhạc nền Lo-Fi Phố Cổ + Tiếng Tách Phụ Đề',
                    cai_dat: [
                      'Rãnh Lời thoại: Bật Bộ Nén (Chuẩn Giọng Nói), tăng EQ nhẹ ở 2.4 kHz (+2 dB) và giảm 150 Hz (-3 dB).',
                      'Rãnh Nhạc nền: Đặt âm lượng -10 dB, bật Hạ Nền Tự Động chọn Lời thoại làm chuẩn với mức giảm -9 dB.',
                      'Xuất bản: Render Master WAV (-14 LUFS) + waveform_peaks.json.',
                    ],
                  },
                  {
                    tieu_de: '2. Dựng Cảnh Hành Động / Animatic Điện Ảnh',
                    nhac_cu: 'Dàn Dây Điện Ảnh + Vút Chuyển Cảnh + Tiếng Nổ Trầm',
                    cai_dat: [
                      'Gom các tiếng nổ và va chạm vào Rãnh Nhóm Bus để nén chung một lực.',
                      'Dùng Xếp lớp Thông minh chồng "Vút Chuyển Cảnh" lên trước "Tiếng Nổ Trầm" khoảng -0.35 giây.',
                      'Đặt Reverb "Hang động" ở mức 25% cho tiếng va chạm kim loại.',
                    ],
                  },
                  {
                    tieu_de: '3. Phối Nhạc Thiền / Cổ Phong Việt Nam',
                    nhac_cu: 'Đàn Tranh + Đàn Bầu + Sáo Trúc + Chuông Chùa + Mưa Rơi',
                    cai_dat: [
                      'Đặt tốc độ dự án 75–82 BPM.',
                      'Mở Khung Phím Nhạc, bật Khóa Thang Âm chọn "Ngũ cung Đạo học" hoặc "Ngũ cung Á Đông".',
                      'Bật Không gian "Rừng sâu" 30–40% cho Sáo Trúc và Đàn Tranh.',
                    ],
                  },
                  {
                    tieu_de: '4. Làm Nhịp Beat Ngắn Cho TikTok / Shorts',
                    nhac_cu: 'Kick Sâu + Snare Đanh + Hi-hat Sáng + Bass 808',
                    cai_dat: [
                      'Mở tab Lưới Gõ Nhịp, chọn mẫu "Phòng Thu Chuẩn" hoặc "Trống Hội".',
                      'Điều chỉnh tốc độ lên 105–120 BPM.',
                      'Kéo đường cong Tự động hóa Âm lượng dâng lên ở đoạn cao trào rồi xuất WAV -14 LUFS.',
                    ],
                  },
                ].map((recipe) => (
                  <div
                    key={recipe.tieu_de}
                    className="rounded-lg border border-[#232834] bg-[#151922] p-4 space-y-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <Sliders className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <h4 className="text-sm font-semibold text-slate-100 font-display">
                        {recipe.tieu_de}
                      </h4>
                    </div>
                    <p className="text-xs text-sky-300">
                      Âm thanh gợi ý: {recipe.nhac_cu}
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-300 list-disc list-inside leading-relaxed">
                      {recipe.cai_dat.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Chân trang modal */}
        <div className="px-4 md:px-6 py-3 border-t border-[#232834] bg-[#161A23] flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-400 truncate">
            Mọi chỉnh sửa đều tự động lưu cục bộ trên máy bạn — có thể Hoàn tác (Ctrl+Z) bất cứ lúc nào.
          </span>
          <button
            onClick={onClose}
            className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            Bắt Đầu Thực Hành
          </button>
        </div>
      </div>
    </div>
  );
};
