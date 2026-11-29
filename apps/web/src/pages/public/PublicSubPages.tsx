import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formatVnd } from '../../design-system/primitives.js';
import { isPublicShowcaseOrigin, PublicLayout, trackPublicEvent } from './PublicLayout.js';
import { SyntheticQuotePreviewCard } from './HomePage.js';

interface ComparisonMatrixRow {
  plantName: string;
  spec: string;
  nurseryAPrice: string;
  nurseryANote: string;
  nurseryBPrice: string;
  nurseryBNote: string;
}

const BUYER_COMPARISON_MATRIX: readonly [ComparisonMatrixRow, ComparisonMatrixRow] = [
  {
    plantName: 'Hoa giấy Mỹ gốc cổ thụ',
    spec: 'Hoành 25cm · Cao 1,5m · Bầu dưỡng vải địa',
    nurseryAPrice: '3.200.000 đ/gốc',
    nurseryANote: 'Bầu dưỡng 45 ngày',
    nurseryBPrice: '2.950.000 đ/gốc',
    nurseryBNote: 'Bầu đánh nóng tại vườn',
  },
  {
    plantName: 'Cúc mâm xôi loại 1 đại',
    spec: 'Tán 60cm · Sọt tre 55cm · Nụ đều',
    nurseryAPrice: '110.000 đ/giỏ',
    nurseryANote: 'Chưa gồm cước chành xe',
    nurseryBPrice: '105.000 đ/giỏ',
    nurseryBNote: 'Chưa gồm bốc xếp',
  },
];

interface TechSpecPillar {
  kicker: string;
  icon: string;
  title: string;
  desc: string;
  standardLine: string;
}

const BUYER_SPEC_PILLARS: readonly [
  TechSpecPillar,
  TechSpecPillar,
  TechSpecPillar,
  TechSpecPillar,
] = [
  {
    kicker: '01 / HÌNH THÁI THÂN',
    icon: 'straighten',
    title: 'Đường kính hoành & Chiều cao thoát thân',
    desc: 'Ghi rõ chu vi gốc (hoành), chiều cao tổng thể và chiều cao thoát thân để đối chiếu đúng yêu cầu hồ sơ cảnh quan.',
    standardLine: 'Chuẩn đo: Hoành cách mặt bầu 10cm',
  },
  {
    kicker: '02 / SINH KHỐI BẦU ĐẤT',
    icon: 'potted_plant',
    title: 'Kỹ thuật dưỡng rễ & Quy cách bầu bọc',
    desc: 'Phân biệt rõ cây bầu ươm dưỡng rễ ổn định, bầu vải địa hay cây bứng nóng trực tiếp tại vườn trước khi so sánh đơn giá.',
    standardLine: 'Chuẩn kiểm: Tỷ lệ rễ cám & độ chặt bầu',
  },
  {
    kicker: '03 / TIẾN ĐỘ THỜI VỤ',
    icon: 'calendar_clock',
    title: 'Thời điểm bứng & Chu kỳ nụ / hoa',
    desc: 'Xác định thời gian bứng dưỡng, độ đồng đều của tán lá và giai đoạn nụ/hoa khớp với mốc bàn giao công trình.',
    standardLine: 'Chuẩn giao: Khớp mốc nghiệm thu dự án',
  },
  {
    kicker: '04 / HẬU CẦN CÔNG TRÌNH',
    icon: 'local_shipping',
    title: 'Tải trọng & Phương án chành xe',
    desc: 'Tách bạch đơn giá tại vựa với phương án xếp xe, tải trọng chành xe và điều kiện bốc xếp tại chân công trình.',
    standardLine: 'Chuẩn cước: Tách riêng 100% khỏi giá cây',
  },
];

export function BuyerLandingPage() {
  const navigate = useNavigate();
  const [boqNote, setBoqNote] = useState('');

  useEffect(() => {
    document.title = 'Giải pháp cho Nhà thầu cảnh quan | SaDecBloom';
    trackPublicEvent('landing_view', '/nha-thau');
  }, []);

  const handleBoqSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    trackPublicEvent('cta_clicked', '/dang-ky-thu-nghiem?type=BUYER_PILOT');
    const query = boqNote.trim()
      ? `?type=BUYER_PILOT&note=${encodeURIComponent(boqNote.trim())}`
      : '?type=BUYER_PILOT';
    navigate(`/dang-ky-thu-nghiem${query}`);
  };

  return (
    <PublicLayout
      stripLeft="CHUẨN HÓA ĐỐI CHIẾU BÁO GIÁ CÂY CÔNG TRÌNH"
      stripRight="Phạm vi: Tài liệu báo giá nhà thầu tự thu thập • Không phải sàn giao dịch"
    >
      {/* 1. 12-Col Editorial Split Hero */}
      <section className="st-hero" aria-label="Giải pháp đối chiếu báo giá cho Nhà thầu cảnh quan">
        <div className="st-container st-hero-grid">
          <div className="st-hero-left">
            <span className="st-eyebrow">DÀNH CHO NHÀ THẦU CẢNH QUAN</span>

            <h1 className="st-hero-title">
              Đối chiếu báo giá cây công trình.
              <br />
              <span className="st-italic">Rõ quy cách từ gốc.</span>
            </h1>

            <p className="st-hero-subtitle">
              Hỗ trợ nhà thầu chuẩn hóa và so sánh các bảng báo giá từ tài liệu người mua tự thu
              thập. SaDecBloom KHÔNG phải sàn giao dịch, KHÔNG kết nối nhà cung cấp tự động và KHÔNG
              trung gian thanh toán.
            </p>

            <ul className="st-hero-bullets">
              <li className="st-hero-bullet">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  check_circle
                </span>
                <span>Đối chiếu đồng nhất hoành gốc, chiều cao thoát thân và quy cách bầu rễ.</span>
              </li>
              <li className="st-hero-bullet">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  check_circle
                </span>
                <span>Tách bạch đơn giá tại vựa với cước chành xe và bốc xếp công trình.</span>
              </li>
              <li className="st-hero-bullet">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  check_circle
                </span>
                <span>Xuất bảng đối chiếu rõ ràng để trình duyệt dự toán BOQ nội bộ.</span>
              </li>
            </ul>

            <div className="st-hero-ctas">
              <Link to="/dang-ky-thu-nghiem?type=BUYER_DISCOVERY" className="st-btn-primary">
                <span className="material-symbols-outlined" aria-hidden="true">
                  assignment
                </span>
                <span>Tham gia khảo sát nhà thầu</span>
              </Link>
              <Link to="/bao-gia-mau" className="st-btn-outline">
                <span>Xem so sánh quy cách mẫu →</span>
              </Link>
            </div>

            <div className="st-hero-trust-line">
              <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                verified
              </span>
              <span>
                Dữ liệu đối chiếu thuộc toàn quyền quản lý của nhà thầu • Chế độ mẫu minh họa
                (SYNTHETIC_ONLY).
              </span>
            </div>
          </div>

          <div className="st-hero-right">
            <div className="st-photo-frame">
              <img
                src="/images/stitch/sadec-contractor-landscape.jpg"
                alt="Không gian cảnh quan cây công trình minh họa"
                className="st-photo-img st-photo-img-home"
                fetchPriority="high"
                decoding="async"
              />
              <div className="st-photo-overlay" aria-hidden="true" />
              <span className="st-photo-tag-dark-left">
                Ảnh minh họa: Quy cách cây công trình &amp; cảnh quan
              </span>
            </div>

            <article
              className="st-quote-card st-matrix-card"
              aria-label="Minh họa ma trận đối chiếu hai vựa mẫu"
            >
              <div className="st-quote-header st-quote-header-compact">
                <div>
                  <div className="st-quote-meta-row">
                    <span className="st-quote-chip">Mẫu minh họa • SYNTHETIC_ONLY</span>
                    <span className="st-quote-code">Đối chiếu BOQ nội bộ</span>
                  </div>
                  <h2 className="st-quote-title">
                    Ma trận đối chiếu cùng quy cách (2 báo giá tự thu thập)
                  </h2>
                </div>
              </div>

              <div className="st-quote-table-wrap">
                <table className="st-quote-table st-matrix-table" aria-label="Bảng đối chiếu 2 vựa mẫu">
                  <thead>
                    <tr>
                      <th scope="col">CHỦNG LOẠI &amp; QUY CÁCH</th>
                      <th scope="col" className="st-num">
                        VỰA MẪU A (TÂN QUY ĐÔNG)
                      </th>
                      <th scope="col" className="st-num">
                        VỰA MẪU B (AN HÒA)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {BUYER_COMPARISON_MATRIX.map((row) => (
                      <tr key={row.plantName}>
                        <td>
                          <div className="st-quote-item-name">{row.plantName}</div>
                          <div className="st-quote-item-spec">{row.spec}</div>
                        </td>
                        <td className="st-num">
                          <strong className="st-matrix-price">{row.nurseryAPrice}</strong>
                          <div className="st-quote-item-spec">{row.nurseryANote}</div>
                        </td>
                        <td className="st-num">
                          <strong className="st-matrix-price">{row.nurseryBPrice}</strong>
                          <div className="st-quote-item-spec">{row.nurseryBNote}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 2. Section 2 — 4 Technical Specification Pillars */}
      <section className="st-band-pillars" aria-label="4 thông số kỹ thuật cây công trình">
        <div className="st-container">
          <div className="st-section-head">
            <span className="st-eyebrow">TIÊU CHUẨN ĐỐI CHIẾU NGHỀ VƯỜN</span>
            <h2 className="st-section-title">
              Minh bạch 4 thông số kỹ thuật sống còn của cây công trình
            </h2>
            <p className="st-section-desc">
              Đưa mọi báo giá rời rạc về cùng hệ quy chiếu kỹ thuật trước khi so sánh đơn giá.
            </p>
          </div>

          <div className="st-grid-4">
            {BUYER_SPEC_PILLARS.map((pillar) => (
              <article key={pillar.kicker} className="st-pillar-card">
                <div className="st-pillar-top">
                  <span className="st-pillar-icon-box" aria-hidden="true">
                    <span className="material-symbols-outlined">{pillar.icon}</span>
                  </span>
                  <span className="st-feature-kicker">{pillar.kicker}</span>
                </div>
                <h3 className="st-feature-title">{pillar.title}</h3>
                <p className="st-feature-desc" style={{ flex: 1 }}>
                  {pillar.desc}
                </p>
                <div className="st-pillar-standard">{pillar.standardLine}</div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Section 3 — Current Research Scope vs Future B2B Roadmap */}
      <section className="st-band-compare" aria-labelledby="roadmap-heading">
        <div className="st-container">
          <div className="st-section-head">
            <p className="st-section-kicker">LỘ TRÌNH THƯƠNG MẠI BẢO CHỨNG</p>
            <h2 id="roadmap-heading" className="st-section-title">
              Phạm vi khảo sát hiện tại và Lộ trình nghiên cứu
            </h2>
            <p className="st-section-desc">
              Minh bạch tuyệt đối về những gì đang thử nghiệm và những ranh giới SaDecBloom không
              vượt qua.
            </p>
          </div>

          <div className="st-compare-grid">
            <article className="st-compare-card st-compare-card-new st-roadmap-card">
              <span className="st-compare-badge st-compare-badge-new">
                Phạm vi khảo sát hiện tại
              </span>
              <h3 className="st-compare-title">Chuẩn hóa tài liệu nhà thầu tự thu thập</h3>
              <ul className="st-compare-list" style={{ flex: 1 }}>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Chuẩn hóa quy cách cây công trình (chiều cao, đường kính gốc, tán, bầu) từ bảng
                    báo giá nhà thầu tự nhận.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Đối chiếu đơn giá cùng quy cách và đơn vị tính để giảm sai sót khi lập dự toán
                    nội bộ.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>Tách bạch chi phí cây tại vựa và chi phí vận chuyển / bốc xếp.</span>
                </li>
              </ul>
              <div className="st-roadmap-status st-roadmap-status-active">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  check_circle
                </span>
                <span>Trạng thái: Đang kiểm thử thực địa (Không thu phí)</span>
              </div>
            </article>

            <article className="st-compare-card st-roadmap-card">
              <span className="st-compare-badge st-compare-badge-old">
                Lộ trình nghiên cứu (Chưa phát hành)
              </span>
              <h3 className="st-compare-title">Không phải sàn giao dịch</h3>
              <ul className="st-compare-list" style={{ flex: 1 }}>
                <li className="st-compare-item st-compare-item-schedule">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    schedule
                  </span>
                  <span>
                    Không tự động chào giá hay kết nối nhà cung cấp ngoài danh sách của nhà thầu.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-schedule">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    schedule
                  </span>
                  <span>Không trung gian thanh toán, không giữ tiền cọc hay thu hộ.</span>
                </li>
                <li className="st-compare-item st-compare-item-schedule">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    schedule
                  </span>
                  <span>
                    Giả thuyết Offer C (<span className="st-tabular">{formatVnd(499_000)}</span>
                    /tháng — công cụ nội bộ) chỉ đang kiểm chứng nhu cầu, chưa mở bán.
                  </span>
                </li>
              </ul>
              <div className="st-roadmap-status">
                <span className="material-symbols-outlined" aria-hidden="true">
                  schedule
                </span>
                <span>Trạng thái: Nghiên cứu giả thuyết — Chưa mở bán thương mại</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 4. Section 4 — Full-Bleed Centered #0B3B24 BOQ Banner */}
      <section className="st-band-cta-fullbleed" aria-label="Hỗ trợ dự toán cảnh quan">
        <div className="st-container st-cta-fullbleed-inner">
          <span className="st-cta-eyebrow">HỖ TRỢ DỰ TOÁN CẢNH QUAN • SYNTHETIC_ONLY</span>
          <h2 className="st-cta-title">
            Gửi danh mục BOQ công trình để nhận báo giá đối chiếu mẫu
          </h2>
          <p className="st-cta-desc">
            Chương trình thử nghiệm nội bộ hỗ trợ nhà thầu chuẩn hóa cấu trúc bảng đối chiếu từ tài
            liệu tự thu thập. Không thu phí, không trung gian giao dịch.
          </p>
          <form className="st-boq-inline-form" onSubmit={handleBoqSubmit}>
            <label htmlFor="boq-inline-input" className="st-sr-only">
              Tên công trình hoặc chủng loại cây cần đối chiếu mẫu
            </label>
            <input
              id="boq-inline-input"
              type="text"
              className="st-boq-inline-input"
              value={boqNote}
              onChange={(e) => setBoqNote(e.target.value)}
              placeholder="VD: 50 Hoa giấy Mỹ gốc cổ thụ, 200 Cúc mâm xôi đại..."
            />
            <button type="submit" className="st-btn-cta-light">
              <span>Gửi yêu cầu đối chiếu</span>
              <span className="material-symbols-outlined" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </form>
        </div>
      </section>
    </PublicLayout>
  );
}

interface WalkthroughStep {
  id: number;
  code: string;
  title: string;
  shortDesc: string;
}

const WALKTHROUGH_STEPS: readonly [
  WalkthroughStep,
  WalkthroughStep,
  WalkthroughStep,
  WalkthroughStep,
] = [
  {
    id: 1,
    code: '1',
    title: 'Ghi nhận thông tin tại giàn',
    shortDesc: 'Chụp lô cây, nhập tên giống, số lượng và quy cách tán/chậu/bầu thực tế.',
  },
  {
    id: 2,
    code: '2',
    title: 'Chuẩn hóa quy cách & tính tiền',
    shortDesc: 'Hệ thống áp chuẩn bầu rễ, cộng thành tiền VND xác định và ước tính tải trọng xe.',
  },
  {
    id: 3,
    code: '3',
    title: 'Chủ vựa kiểm duyệt 100%',
    shortDesc: 'Rà soát từng dòng giá, tách riêng cước chành xe và xác nhận trước khi xuất bản.',
  },
  {
    id: 4,
    code: '4',
    title: 'Xuất phiếu A4 & gửi qua Zalo',
    shortDesc: 'Chia sẻ bản báo giá rõ ràng ngay trong Zalo quen thuộc hoặc in A4 đối chiếu.',
  },
];

interface A4ManifestRow {
  stt: string;
  name: string;
  latinName: string;
  spec: string;
  unit: string;
  qty: string;
  totalVnd: string;
}

const A4_MANIFEST_ROWS: readonly [A4ManifestRow, A4ManifestRow] = [
  {
    stt: '01',
    name: 'Cúc mâm xôi vàng (Loại 1 đại)',
    latinName: 'Chrysanthemum morifolium',
    spec: 'Tán 60cm · Sọt tre 55cm · Nụ đều',
    unit: 'Cặp',
    qty: '100',
    totalVnd: '11.000.000 ₫',
  },
  {
    stt: '02',
    name: 'Hoa giấy Mỹ ghép ngũ sắc',
    latinName: 'Bougainvillea spectabilis',
    spec: 'Hoành 18cm · Cao 1,2m · Bầu C12',
    unit: 'Chậu',
    qty: '25',
    totalVnd: '7.500.000 ₫',
  },
];

interface BotanicalStandardRow {
  containerType: string;
  diameterCm: string;
  heightCm: string;
  compatibleSpecies: string;
  truckLoad5T: string;
  rootDrynessReq: string;
}

const BOTANICAL_STANDARD_ROWS: readonly [
  BotanicalStandardRow,
  BotanicalStandardRow,
  BotanicalStandardRow,
  BotanicalStandardRow,
] = [
  {
    containerType: 'Sọt tre cúc mâm xôi (Loại Đại)',
    diameterCm: '50–55cm',
    heightCm: '35–40cm',
    compatibleSpecies: 'Cúc mâm xôi vàng, Cúc Hàn Quốc',
    truckLoad5T: '240–280 sọt',
    rootDrynessReq: 'Ráo mặt bầu 24h trước xếp xe',
  },
  {
    containerType: 'Chậu nhựa đúc C11',
    diameterCm: '28–30cm',
    heightCm: '26cm',
    compatibleSpecies: 'Hoa giấy Mỹ, Vạn thọ Pháp, Dạ yến thảo',
    truckLoad5T: '650–750 chậu',
    rootDrynessReq: 'Ẩm nhẹ, không đọng nước đáy',
  },
  {
    containerType: 'Chậu nhựa treo C9',
    diameterCm: '20–22cm',
    heightCm: '18cm',
    compatibleSpecies: 'Dừa cạn rủ, Dạ yến thảo, Triệu chuông',
    truckLoad5T: '1.400–1.600 chậu',
    rootDrynessReq: 'Ráo nước hoàn toàn khi xếp tầng',
  },
  {
    containerType: 'Bầu ươm dưỡng vải địa (Root Pouch)',
    diameterCm: '40–45cm',
    heightCm: '40cm',
    compatibleSpecies: 'Bàng Đài Loan, Hoa giấy cổ thụ, Lộc vừng',
    truckLoad5T: '180–220 bầu',
    rootDrynessReq: 'Bầu chắc, dưỡng rễ tối thiểu 30 ngày',
  },
];

export function HowItWorksPage() {
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  useEffect(() => {
    document.title = 'Cách hoạt động | SaDecBloom';
    trackPublicEvent('page_view', '/cach-hoat-dong');
  }, []);

  return (
    <PublicLayout>
      {/* 1. Hero Header + 3 Action Pills */}
      <section className="st-subpage-band">
        <div className="st-container">
          <div className="st-section-head" style={{ maxWidth: '820px' }}>
            <span className="st-eyebrow">QUY TRÌNH CHUẨN HÓA • PROTOTYPE / SYNTHETIC_ONLY</span>
            <h1 className="st-hero-title">
              Từ liếp vườn Sa Đéc đến{' '}
              <span className="st-italic">bảng báo giá chuẩn gửi Zalo.</span>
            </h1>
            <p className="st-hero-subtitle">
              Quy trình 4 bước giúp chủ vựa khóa chặt quy cách chậu/bầu/tán, tách bạch tiền hàng với
              cước chành xe và xuất phiếu báo giá khổ A4 rõ ràng trước khi gửi khách qua Zalo.
            </p>
            <div className="st-action-pills">
              <a href="#a4-quote-sheet" className="st-btn-primary">
                <span className="material-symbols-outlined" aria-hidden="true">
                  description
                </span>
                <span>Xem mẫu báo giá A4</span>
              </a>
              <a href="#botanical-standard-table" className="st-btn-outline">
                <span className="material-symbols-outlined" aria-hidden="true">
                  straighten
                </span>
                <span>Xem bảng quy chuẩn bầu rễ</span>
              </a>
              <Link to="/dang-ky-thu-nghiem" className="st-btn-outline">
                <span className="material-symbols-outlined" aria-hidden="true">
                  post_add
                </span>
                <span>Đăng ký thử nghiệm</span>
              </Link>
            </div>
          </div>

          {/* 2. 4/8 Grid: Left Timeline + Provenance + Truck Load | Right Electronic A4 Sheet */}
          <div className="st-hiw-grid-4-8" aria-label="Quy trình 4 bước và mẫu báo giá A4">
            <div className="st-hiw-left">
              <div className="st-card-white st-timeline-card">
                <h2 className="st-timeline-heading">4 bước lập báo giá chuẩn</h2>
                <ol className="st-timeline-list">
                  {WALKTHROUGH_STEPS.map((step, index) => {
                    const isActive = index === activeStepIndex;
                    return (
                      <li
                        key={step.id}
                        className={`st-timeline-item${isActive ? ' active' : ''}`}
                      >
                        <button
                          type="button"
                          className="st-timeline-btn"
                          aria-current={isActive ? 'step' : undefined}
                          onClick={() => setActiveStepIndex(index)}
                        >
                          <span className="st-timeline-node">{step.code}</span>
                          <span className="st-timeline-body">
                            <span className="st-timeline-title">{step.title}</span>
                            <span className="st-timeline-desc">{step.shortDesc}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <aside className="st-provenance-box" aria-label="Bảo chứng nguồn cội Sa Đéc">
                <div className="st-provenance-box-head">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    verified
                  </span>
                  <strong>Bảo chứng nguồn cội Sa Đéc</strong>
                </div>
                <p>
                  Thông số bầu đất, sọt tre và đường kính tán được đối chiếu trực tiếp từ tập quán
                  canh tác tại Tân Quy Đông, Tân Khánh Đông và An Hòa.
                </p>
              </aside>

              <aside className="st-truck-widget" aria-label="Tải trọng khoang dự tính">
                <div className="st-truck-widget-head">
                  <span className="st-truck-widget-label">Tải trọng khoang dự tính</span>
                  <strong className="st-tabular">68%</strong>
                </div>
                <p className="st-truck-widget-sub">Xe 3.5 Tấn sàn đôi — 68% (Ước tính mẫu)</p>
                <div
                  className="st-truck-progress-track"
                  role="progressbar"
                  aria-valuenow={68}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Tải trọng khoang xe 68%"
                >
                  <div className="st-truck-progress-fill" style={{ width: '68%' }} />
                </div>
              </aside>
            </div>

            <div className="st-hiw-right" id="a4-quote-sheet">
              <article
                className="st-a4-sheet"
                aria-label="Phiếu báo giá thương mại điện tử khổ A4 (Mẫu minh họa)"
              >
                <div className="st-a4-chrome">
                  <div className="st-a4-dots" aria-hidden="true">
                    <span className="st-a4-dot" />
                    <span className="st-a4-dot" />
                    <span className="st-a4-dot" />
                  </div>
                  <span className="st-a4-chrome-title">
                    PHIẾU BÁO GIÁ THƯƠNG MẠI ĐIỆN TỬ • KHỔ A4
                  </span>
                  <button
                    type="button"
                    className="st-a4-print-btn"
                    onClick={() => window.print()}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      print
                    </span>
                    <span>In A4</span>
                  </button>
                </div>

                <div className="st-a4-body">
                  {/* 3-Col Beneficiary Bar */}
                  <div className="st-a4-beneficiary">
                    <div>
                      <span className="st-a4-meta-label">ĐƠN VỊ PHÁT HÀNH (MẪU)</span>
                      <strong>Vựa Hoa Kiểng Mẫu Tân Quy Đông</strong>
                      <p>Sa Đéc, Đồng Tháp • SYNTHETIC_ONLY</p>
                    </div>
                    <div>
                      <span className="st-a4-meta-label">ĐƠN VỊ NHẬN BÁO GIÁ (MẪU)</span>
                      <strong>Công ty Cảnh quan Minh Họa</strong>
                      <p>Hạng mục: Hoa lễ &amp; cây công trình</p>
                    </div>
                    <div className="st-a4-beneficiary-right">
                      <span className="st-quote-chip">Mẫu minh họa</span>
                      <strong>Mã phiếu: SB-A4-001</strong>
                      <p>Hiệu lực giá mẫu: 03 ngày</p>
                    </div>
                  </div>

                  {/* 6-Col Manifest Table */}
                  <div className="st-quote-table-wrap">
                    <table className="st-quote-table st-a4-table" aria-label="Bảng kê chủng loại khổ A4">
                      <thead>
                        <tr>
                          <th scope="col">STT</th>
                          <th scope="col">Chủng loại &amp; Tên khoa học</th>
                          <th scope="col">Quy cách chậu/tán</th>
                          <th scope="col">ĐVT</th>
                          <th scope="col" className="st-num">
                            SL
                          </th>
                          <th scope="col" className="st-num">
                            Thành tiền
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {A4_MANIFEST_ROWS.map((row) => (
                          <tr key={row.stt}>
                            <td className="st-tabular">{row.stt}</td>
                            <td>
                              <div className="st-quote-item-name">{row.name}</div>
                              <div className="st-a4-latin">{row.latinName}</div>
                            </td>
                            <td>{row.spec}</td>
                            <td>{row.unit}</td>
                            <td className="st-num">{row.qty}</td>
                            <td className="st-num">
                              <strong>{row.totalVnd}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Botanical Specimen Photo Strip */}
                  <figure className="st-a4-photo-strip">
                    <img
                      src="/images/sadec-studio-botanical.jpg"
                      alt="Ảnh minh họa mẫu lô hoa kiểng Sa Đéc đính kèm phiếu báo giá"
                      className="st-a4-photo-img"
                    />
                    <figcaption className="st-a4-photo-caption">
                      <span>Ảnh lô cây đối chiếu tại vườn (Mẫu minh họa • SYNTHETIC_ONLY)</span>
                      <span>Chụp trước khi xuất hàng</span>
                    </figcaption>
                  </figure>

                  {/* 2-Col Logistics Unbundling + Total Box */}
                  <div className="st-a4-logistics-grid">
                    <div className="st-a4-logistics-note">
                      <span className="st-a4-meta-label">TÁCH BẠCH CƯỚC CHÀNH XE &amp; BỐC XẾP</span>
                      <p>
                        Đơn giá trên là giá giao tại vựa Sa Đéc. Cước xe tải 3.5 tấn sàn đôi và chi
                        phí bốc xếp tại chân công trình được tách riêng theo thỏa thuận thực tế giữa
                        chủ vựa và nhà xe. Không gắn mã QR ngân hàng giả lập.
                      </p>
                    </div>
                    <div className="st-a4-total-box">
                      <span className="st-a4-meta-label">TỔNG TIỀN HÀNG TẠI VỰA (MẪU)</span>
                      <strong className="st-a4-total-amount st-tabular">18.500.000 VNĐ</strong>
                      <span className="st-a4-total-sub">
                        Chưa bao gồm cước vận chuyển chành xe
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3 — Editorial Comparison */}
      <section className="st-band-compare" aria-label="Đối chiếu cách làm cũ và tiêu chuẩn SaDecBloom">
        <div className="st-container">
          <div className="st-section-head">
            <span className="st-eyebrow">ĐỐI CHIẾU QUY TRÌNH</span>
            <h2 className="st-section-title">
              Cách làm tin nhắn cũ đối chiếu cùng Tiêu chuẩn SaDecBloom
            </h2>
          </div>

          <div className="st-compare-grid">
            <article className="st-compare-card st-compare-card-flex">
              <span className="st-compare-badge st-compare-badge-old">
                Tập quán cũ qua tin nhắn rải rác
              </span>
              <ul className="st-compare-list" style={{ flex: 1 }}>
                <li className="st-compare-item st-compare-item-old">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    cancel
                  </span>
                  <span>
                    <strong>Ảnh chụp vụn vặt:</strong> Gửi hàng chục ảnh rời rạc trong khung chat
                    Zalo, khách khó đối chiếu ảnh nào ứng với đơn giá nào.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-old">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    cancel
                  </span>
                  <span>
                    <strong>Lệch kích thước sọt tre:</strong> Ghi chung chung &ldquo;loại lớn / loại
                    nhỏ&rdquo;, dễ phát sinh tranh cãi đường kính tán khi giao hàng.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-old">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    cancel
                  </span>
                  <span>
                    <strong>Cước xe mập mờ:</strong> Gộp hoặc bỏ sót chi phí chành xe và bốc xếp
                    khiến biên lợi nhuận bị hao hụt ngoài dự kiến.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-old">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    cancel
                  </span>
                  <span>
                    <strong>Thất lạc thỏa thuận:</strong> Tin nhắn trôi nhanh qua nhiều ngày, khó
                    tra cứu lại phiên bản báo giá đã chốt với khách sỉ.
                  </span>
                </li>
              </ul>
              <div className="st-compare-outcome st-compare-outcome-bad">
                <strong>Hậu quả:</strong> Mất thời gian giải thích lại nhiều lần, dễ lệch đơn khi
                xếp xe và giảm uy tín khi làm việc với nhà thầu lớn.
              </div>
            </article>

            <article className="st-compare-card st-compare-card-new st-compare-card-flex">
              <span className="st-compare-badge st-compare-badge-new">
                Quy chuẩn Báo giá SaDecBloom
              </span>
              <ul className="st-compare-list" style={{ flex: 1 }}>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Gói gọn trong 1 bảng chuẩn:</strong> Toàn bộ giống cây, ảnh lô hàng và
                    đơn giá hiển thị liền mạch trên một phiếu A4 duy nhất.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Quy đổi rõ quy cách chậu/sọt:</strong> Ghi chính xác đường kính miệng,
                    chiều cao bầu và tình trạng nụ ngay cạnh tên giống.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Tách cước sòng phẳng:</strong> Tiền hàng tại vựa tách bạch hoàn toàn với
                    cước chành xe và bốc xếp để hai bên dễ thống nhất.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Xuất bản in rõ ràng khi chủ vựa xác nhận:</strong> Chủ vựa kiểm duyệt
                    100% rồi mới gửi thủ công qua Zalo hoặc in A4 lưu hồ sơ.
                  </span>
                </li>
              </ul>
              <div className="st-compare-outcome st-compare-outcome-good">
                <strong>Lợi ích:</strong> Chốt đơn nhanh gọn, giảm tối đa sai lệch quy cách khi giao
                nhận và tạo sự tin cậy chuyên nghiệp cho vựa Sa Đéc.
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Section 4 — High-Density Botanical Standard Reference Table (6 Columns) */}
      <section
        id="botanical-standard-table"
        className="st-band-ref-table"
        aria-label="Bảng thông số chậu sọt và khả năng xếp xe tiêu chuẩn"
      >
        <div className="st-container">
          <div className="st-section-head">
            <span className="st-eyebrow">QUY CÁCH NÔNG HỌC SA ĐÉC</span>
            <h2 className="st-section-title">
              Bảng thông số chậu sọt &amp; Khả năng xếp xe tiêu chuẩn (Tham khảo)
            </h2>
          </div>

          <div className="md3-table-wrap">
            <table className="st-ref-table">
              <thead>
                <tr>
                  <th scope="col">Tên quy cách</th>
                  <th scope="col" className="st-num">
                    Đường kính miệng
                  </th>
                  <th scope="col" className="st-num">
                    Chiều cao bầu
                  </th>
                  <th scope="col">Chủng loại tương thích</th>
                  <th scope="col" className="st-num">
                    Sức chứa xe tải 5 Tấn
                  </th>
                  <th scope="col">Độ ráo rễ yêu cầu</th>
                </tr>
              </thead>
              <tbody>
                {BOTANICAL_STANDARD_ROWS.map((row) => (
                  <tr key={row.containerType}>
                    <td style={{ fontWeight: 600 }}>{row.containerType}</td>
                    <td className="st-num">{row.diameterCm}</td>
                    <td className="st-num">{row.heightCm}</td>
                    <td>{row.compatibleSpecies}</td>
                    <td className="st-num" style={{ fontWeight: 600, color: 'var(--st-primary)' }}>
                      {row.truckLoad5T}
                    </td>
                    <td>{row.rootDrynessReq}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 5 — Deep Pine Botanical Call To Action Section */}
      <section className="st-cta-split-band" aria-label="Đăng ký trải nghiệm tạo báo giá chuẩn">
        <div className="st-container">
          <div className="st-cta-split-grid">
            <div className="st-cta-split-left">
              <span className="st-cta-eyebrow">CHƯƠNG TRÌNH THỬ NGHIỆM CHỦ VỰA</span>
              <h2 className="st-cta-title">
                Trải nghiệm tạo báo giá chuẩn cho vụ hoa của bạn.
              </h2>
              <p className="st-cta-desc">
                Đăng ký tham gia kiểm thử nội bộ để thử nghiệm cấu trúc bảng báo giá sỉ rõ quy
                cách và tách bạch cước chành xe trước khi gửi khách qua Zalo.
              </p>
              <div className="st-cta-actions" style={{ marginTop: '8px' }}>
                <Link to="/dang-ky-thu-nghiem?type=SELLER_PILOT" className="st-btn-cta-light">
                  <span>Đăng ký thử nghiệm cho Chủ vựa</span>
                  <span className="material-symbols-outlined" aria-hidden="true">
                    arrow_forward
                  </span>
                </Link>
                <Link to="/bao-gia-mau" className="st-btn-cta-ghost">
                  <span>Thử tính trên báo giá mẫu</span>
                </Link>
              </div>
            </div>

            <aside className="st-cta-commit-box" aria-label="Cam kết thực nghiệm">
              <h3 className="st-cta-commit-title">Cam kết thực nghiệm</h3>
              <ul className="st-cta-commit-list">
                <li className="st-cta-commit-item">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>Không can thiệp hoặc chiết khấu giá thỏa thuận của chủ vườn</span>
                </li>
                <li className="st-cta-commit-item">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>Không gắn QR ngân hàng ảo</span>
                </li>
                <li className="st-cta-commit-item">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>Minh bạch trạng thái thử nghiệm</span>
                </li>
              </ul>
              <p className="st-cta-commit-address">
                Khu vực thực nghiệm: Làng hoa Sa Đéc, Đồng Tháp • PROTOTYPE / SYNTHETIC_ONLY
              </p>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export function SampleQuotePage() {
  useEffect(() => {
    document.title = 'Báo giá mẫu (Dữ liệu giả lập) | SaDecBloom';
    trackPublicEvent('sample_quote_viewed', '/bao-gia-mau');
  }, []);

  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container">
          <div className="st-section-head">
            <span className="st-eyebrow">MẪU BÁO GIÁ MINH HỌA • DỮ LIỆU MẪU</span>
            <h1 className="st-hero-title">
              Báo giá mẫu <span className="st-italic">(Dữ liệu giả lập)</span>
            </h1>
            <p className="st-hero-subtitle" style={{ marginBottom: 0 }}>
              Trang này minh họa bố cục một bảng báo giá sỉ hoa kiểng chuẩn quy cách với phép tính
              tiền hàng xác định. Mọi số liệu đều là giả lập để xem trước.
            </p>
          </div>

          <div className="st-supporting-grid">
            <div className="st-supporting-main">
              <SyntheticQuotePreviewCard />
            </div>

            <aside className="st-supporting-aside st-card-tint" aria-label="Giải thích cấu trúc báo giá mẫu">
              <h2 className="st-compare-title" style={{ marginBottom: '14px' }}>
                4 điểm cốt lõi của bảng báo giá
              </h2>
              <ul className="st-compare-list" style={{ marginBottom: '24px' }}>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Rõ quy cách:</strong> Ghi đầy đủ kích thước tán, bầu/chậu và tình trạng
                    nụ ngay cạnh tên giống.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Tách bạch cước chành xe:</strong> Tiền hàng tại vựa tách riêng với chi
                    phí vận chuyển và bốc xếp.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Tính toán VND xác định:</strong> Công thức nhân số lượng và đơn giá minh
                    bạch, hạn chế sai sót cộng tay.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    <strong>Nhãn dữ liệu mẫu:</strong> Không gắn mã QR ngân hàng, không phải chào
                    giá thương mại thực tế.
                  </span>
                </li>
              </ul>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <Link to="/dang-ky-thu-nghiem" className="st-btn-primary" style={{ width: '100%' }}>
                  Đăng ký tham gia thử nghiệm
                </Link>
                <Link to="/chu-vua" className="st-btn-outline" style={{ width: '100%' }}>
                  Xem quy trình cho Chủ vựa
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export function PilotRegistrationPage() {
  const isShowcase = isPublicShowcaseOrigin();
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type');
  const initialType =
    typeParam === 'BUYER_DISCOVERY' || typeParam === 'BUYER_PILOT'
      ? 'BUYER_DISCOVERY'
      : typeParam === 'GENERAL_INQUIRY'
        ? 'GENERAL_INQUIRY'
        : 'SELLER_PILOT';

  const [inquiryType, setInquiryType] = useState<
    'SELLER_PILOT' | 'BUYER_DISCOVERY' | 'GENERAL_INQUIRY'
  >(initialType);
  const [organizationName, setOrganizationName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [productSegment, setProductSegment] = useState('');
  const [geographicArea, setGeographicArea] = useState('Sa Đéc, Đồng Tháp');
  const [quotationFrequency, setQuotationFrequency] = useState('');
  const [currentWorkflow, setCurrentWorkflow] = useState('');
  const [mainProblem, setMainProblem] = useState(() => searchParams.get('note') ?? '');
  const [preferredContactChannel, setPreferredContactChannel] = useState<
    'ZALO_MANUAL' | 'PHONE_CALLBACK' | 'EMAIL_FOLLOWUP'
  >('ZALO_MANUAL');
  const [contactValue, setContactValue] = useState('');
  const [privacyNoticeAck, setPrivacyNoticeAck] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Đăng ký tham gia chương trình thử nghiệm | SaDecBloom';
    trackPublicEvent('form_started', '/dang-ky-thu-nghiem');
  }, []);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (isShowcase) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!privacyNoticeAck) {
      setErrorMsg('Vui lòng xác nhận đã đọc Thông báo quyền riêng tư trước khi gửi.');
      trackPublicEvent('form_validation_failed', '/dang-ky-thu-nghiem');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/public/leads/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryType,
          organizationName,
          businessType,
          productSegment,
          geographicArea,
          quotationFrequency,
          currentWorkflow,
          mainProblem,
          preferredContactChannel,
          contactValue,
          privacyNoticeAck: true,
          marketingOptIn,
          syntheticModeAck: true,
          utmSource: searchParams.get('utm_source') ?? '',
          utmMedium: searchParams.get('utm_medium') ?? '',
          utmCampaign: searchParams.get('utm_campaign') ?? '',
          utmContent: searchParams.get('utm_content') ?? '',
          utmTerm: searchParams.get('utm_term') ?? '',
          referralCode: searchParams.get('ref') ?? '',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        dedupStatus?: string;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Không thể ghi nhận đăng ký. Vui lòng kiểm tra lại thông tin.');
        trackPublicEvent('form_validation_failed', '/dang-ky-thu-nghiem');
        return;
      }
      setSuccessMsg(
        `${json.message ?? 'Đã ghi nhận đăng ký giả lập.'} (Trạng thái dedup: ${json.dedupStatus ?? 'UNIQUE'})`,
      );
      trackPublicEvent('form_submitted', '/dang-ky-thu-nghiem');
    } catch {
      setErrorMsg('Lỗi kết nối tới máy chủ cục bộ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container st-narrow">
          <span className="st-eyebrow">
            {isShowcase
              ? 'CHẾ ĐỘ GIỚI THIỆU (PUBLIC SHOWCASE • CHƯA THU THẬP DỮ LIỆU)'
              : 'CHẾ ĐỘ GIẢ LẬP (SYNTHETIC_ONLY • REAL_LEAD_CAPTURE: HOLD)'}
          </span>
          <h1 className="st-hero-title">
            Đăng ký quan tâm <span className="st-italic">chương trình thử nghiệm</span>
          </h1>
          <p className="st-hero-subtitle">
            {isShowcase
              ? 'Trang giới thiệu công khai chỉ phục vụ tham khảo quy trình và mẫu báo giá chuẩn. Không thu thập thông tin cá nhân trực tuyến.'
              : 'Biểu mẫu này phục vụ kiểm thử nội bộ với dữ liệu giả lập. Không gửi tin nhắn Zalo/SMS/Email tự động và không thu phí.'}
          </p>

          {isShowcase ? (
            <div
              className="st-card-white"
              role="status"
              style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <span
                  className="material-symbols-outlined st-icon-filled"
                  aria-hidden="true"
                  style={{ color: 'var(--st-primary)', flexShrink: 0, marginTop: '2px' }}
                >
                  info
                </span>
                <div>
                  <h2
                    className="st-compare-title"
                    style={{ margin: '0 0 8px', color: 'var(--st-primary)' }}
                  >
                    Chế độ giới thiệu (Showcase) — Chưa mở thu thập thông tin khách hàng trực tuyến
                  </h2>
                  <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.7, color: 'var(--st-muted)' }}>
                    Hệ thống đang ở chế độ giới thiệu công khai (read-only showcase). Để bảo vệ quyền
                    riêng tư và đảm bảo quy trình kiểm thử thực địa có kiểm soát, biểu mẫu gửi thông
                    tin trực tuyến tạm thời chưa mở trên tên miền này.
                  </p>
                </div>
              </div>

              <div className="st-hero-ctas" style={{ marginTop: '4px' }}>
                <Link to="/bao-gia-mau" className="st-btn-primary">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    description
                  </span>
                  <span>Xem báo giá mẫu</span>
                </Link>
                <Link to="/cach-hoat-dong" className="st-btn-outline">
                  <span>Xem cách hoạt động →</span>
                </Link>
              </div>
            </div>
          ) : (
            <form
            className="st-card-white"
            onSubmit={(e) => void handleSubmit(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}
          >
            {/* Group 1: Organization */}
            <fieldset
              style={{
                border: 'none',
                padding: 0,
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <legend
                style={{
                  fontFamily: 'var(--st-font-serif)',
                  fontWeight: 600,
                  fontSize: '18px',
                  marginBottom: '8px',
                  color: 'var(--st-primary)',
                }}
              >
                1. Thông tin cơ sở (giả lập)
              </legend>

              <label className="st-field">
                <span className="st-label">Nhóm đăng ký</span>
                <select
                  className="st-select"
                  value={inquiryType}
                  onChange={(e) => setInquiryType(e.target.value as typeof inquiryType)}
                >
                  <option value="SELLER_PILOT">Chủ vựa hoa kiểng (Seller Pilot)</option>
                  <option value="BUYER_DISCOVERY">Nhà thầu cảnh quan (Buyer Discovery)</option>
                  <option value="GENERAL_INQUIRY">Tìm hiểu chung</option>
                </select>
              </label>

              <label className="st-field">
                <span className="st-label">Tên cơ sở / doanh nghiệp (giả lập) *</span>
                <input
                  className="st-input"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="VD: Vựa Hoa Kiểng Mẫu Sa Đéc"
                />
              </label>

              <div className="st-form-grid-2">
                <label className="st-field">
                  <span className="st-label">Loại hình kinh doanh</span>
                  <input
                    className="st-input"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    placeholder="VD: Vựa bán sỉ quanh năm / Nhà thầu"
                  />
                </label>
                <label className="st-field">
                  <span className="st-label">Khu vực địa lý *</span>
                  <input
                    className="st-input"
                    required
                    value={geographicArea}
                    onChange={(e) => setGeographicArea(e.target.value)}
                  />
                </label>
              </div>
            </fieldset>

            {/* Group 2: Quotation Workflow */}
            <fieldset
              style={{
                border: 'none',
                borderTop: '1px solid var(--st-border)',
                padding: '20px 0 0',
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <legend
                style={{
                  fontFamily: 'var(--st-font-serif)',
                  fontWeight: 600,
                  fontSize: '18px',
                  paddingTop: '12px',
                  marginBottom: '8px',
                  color: 'var(--st-primary)',
                }}
              >
                2. Nhu cầu báo giá thực tế
              </legend>

              <div className="st-form-grid-2">
                <label className="st-field">
                  <span className="st-label">Nhóm sản phẩm / loại dự án</span>
                  <input
                    className="st-input"
                    value={productSegment}
                    onChange={(e) => setProductSegment(e.target.value)}
                    placeholder="VD: Cây công trình, cây nội thất"
                  />
                </label>
                <label className="st-field">
                  <span className="st-label">Tần suất báo giá / mua hàng</span>
                  <input
                    className="st-input"
                    value={quotationFrequency}
                    onChange={(e) => setQuotationFrequency(e.target.value)}
                    placeholder="VD: 5–10 báo giá/tuần"
                  />
                </label>
              </div>

              <label className="st-field">
                <span className="st-label">Quy trình báo giá hiện tại</span>
                <input
                  className="st-input"
                  value={currentWorkflow}
                  onChange={(e) => setCurrentWorkflow(e.target.value)}
                  placeholder="VD: Nhắn tin Zalo + gửi ảnh thủ công"
                />
              </label>

              <label className="st-field">
                <span className="st-label">Khó khăn chính cần giải quyết *</span>
                <textarea
                  className="st-textarea"
                  required
                  rows={3}
                  value={mainProblem}
                  onChange={(e) => setMainProblem(e.target.value)}
                  placeholder="Mô tả ngắn vấn đề khi lập hoặc so sánh báo giá..."
                />
              </label>
            </fieldset>

            {/* Group 3: Contact & Consent */}
            <fieldset
              style={{
                border: 'none',
                borderTop: '1px solid var(--st-border)',
                padding: '20px 0 0',
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <legend
                style={{
                  fontFamily: 'var(--st-font-serif)',
                  fontWeight: 600,
                  fontSize: '18px',
                  paddingTop: '12px',
                  marginBottom: '8px',
                  color: 'var(--st-primary)',
                }}
              >
                3. Kênh liên hệ &amp; xác nhận
              </legend>

              <div className="st-form-grid-2">
                <label className="st-field">
                  <span className="st-label">Kênh liên hệ ưu tiên (chọn 1)</span>
                  <select
                    className="st-select"
                    value={preferredContactChannel}
                    onChange={(e) =>
                      setPreferredContactChannel(e.target.value as typeof preferredContactChannel)
                    }
                  >
                    <option value="ZALO_MANUAL">Zalo thủ công</option>
                    <option value="PHONE_CALLBACK">Gọi lại điện thoại</option>
                    <option value="EMAIL_FOLLOWUP">Email</option>
                  </select>
                </label>
                <label className="st-field">
                  <span className="st-label">Thông tin liên hệ giả lập *</span>
                  <input
                    className="st-input"
                    required
                    value={contactValue}
                    onChange={(e) => setContactValue(e.target.value)}
                    placeholder="VD: synthetic-demo-01"
                  />
                </label>
              </div>

              <label
                style={{
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'flex-start',
                  cursor: 'pointer',
                  minHeight: '44px',
                  paddingTop: '4px',
                }}
              >
                <input
                  type="checkbox"
                  checked={privacyNoticeAck}
                  onChange={(e) => setPrivacyNoticeAck(e.target.checked)}
                  style={{ width: '20px', height: '20px', marginTop: '2px', flexShrink: 0 }}
                />
                <span style={{ fontSize: '14px', color: 'var(--st-ink)' }}>
                  Tôi hiểu đây là chế độ dữ liệu giả lập (SYNTHETIC_ONLY) và đã đọc{' '}
                  <Link
                    to="/bao-mat"
                    style={{ color: 'var(--st-primary)', textDecoration: 'underline' }}
                  >
                    Thông báo quyền riêng tư (Dự thảo)
                  </Link>
                  . *
                </span>
              </label>

              <label
                style={{
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'flex-start',
                  cursor: 'pointer',
                  minHeight: '44px',
                }}
              >
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  style={{ width: '20px', height: '20px', marginTop: '2px', flexShrink: 0 }}
                />
                <span style={{ fontSize: '14px', color: 'var(--st-muted)' }}>
                  (Tùy chọn, không bắt buộc) Đồng ý nhận cập nhật tiến độ nghiên cứu SaDecBloom.
                </span>
              </label>
            </fieldset>

            <div>
              <button
                type="submit"
                className="st-btn-primary"
                disabled={busy}
                style={{ width: '100%', cursor: busy ? 'not-allowed' : 'pointer', border: 'none' }}
              >
                {busy ? 'Đang xử lý…' : 'Gửi đăng ký thử nghiệm (Giả lập)'}
              </button>

              {errorMsg && (
                <div role="alert" className="st-alert-error" style={{ marginTop: '12px' }}>
                  {errorMsg}
                </div>
              )}
              {successMsg && (
                <div role="status" className="st-alert-success" style={{ marginTop: '12px' }}>
                  {successMsg}
                </div>
              )}
            </div>
          </form>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}

interface PublicArticle {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body_md?: string;
  pillar: string;
  audience: string;
  claim_verification_status: string;
}

export function KnowledgeHubPage() {
  const [items, setItems] = useState<PublicArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Kiến thức báo giá sỉ & quy cách hoa kiểng | SaDecBloom';
    trackPublicEvent('page_view', '/kien-thuc');
    void fetch('/api/public/content')
      .then(async (r) => {
        if (!r.ok) {
          setLoadError('Không thể tải danh sách bài viết lúc này.');
          return;
        }
        const d = (await r.json().catch(() => ({}))) as { items?: PublicArticle[] };
        setItems(d.items ?? []);
      })
      .catch(() => setLoadError('Lỗi kết nối khi tải thư viện kiến thức.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container">
          <div className="st-section-head">
            <span className="st-eyebrow">KIẾN THỨC NGÀNH HOA KIỂNG</span>
            <h1 className="st-hero-title">
              Thư viện Kiến thức <span className="st-italic">(Bản xem trước cục bộ)</span>
            </h1>
            <p className="st-hero-subtitle" style={{ marginBottom: 0 }}>
              Các bài hướng dẫn thực hành về báo giá sỉ, quy cách hoa kiểng và chuẩn hóa bảng báo
              giá cây công trình.
            </p>
          </div>

          {loading && (
            <p style={{ color: 'var(--st-muted)', fontSize: '14px' }}>
              Đang tải danh sách bài viết…
            </p>
          )}
          {loadError && (
            <div role="alert" className="st-alert-error" style={{ maxWidth: '680px' }}>
              {loadError}
            </div>
          )}
          {!loading && !loadError && items.length === 0 && (
            <div className="st-card-white" style={{ maxWidth: '680px' }}>
              Chưa có bài viết nào được xuất bản trong bản xem trước cục bộ.
            </div>
          )}

          <div className="st-compare-grid">
            {items.map((item) => (
              <article
                key={item.id}
                className="st-card-white"
                style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
              >
                <div>
                  <span className="st-quote-chip">{item.claim_verification_status}</span>
                </div>
                <h2 className="st-feature-title">
                  <Link to={`/kien-thuc/${item.slug}`}>{item.title}</Link>
                </h2>
                <p className="st-feature-desc" style={{ flex: 1 }}>
                  {item.summary}
                </p>
                <div style={{ marginTop: '6px' }}>
                  <Link to={`/kien-thuc/${item.slug}`} className="st-link-secondary">
                    <span>Đọc chi tiết</span>
                    <span className="material-symbols-outlined" aria-hidden="true">
                      arrow_forward
                    </span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export function KnowledgeDetailPage() {
  const { slug } = useParams();
  const [article, setArticle] = useState<PublicArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setNotFound(false);
    setArticle(null);
    trackPublicEvent('page_view', `/kien-thuc/${slug}`);
    void fetch(`/api/public/content/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        if (!r.ok) {
          setNotFound(true);
          document.title = 'Không tìm thấy bài viết | SaDecBloom';
          return;
        }
        const d = (await r.json().catch(() => ({}))) as { item?: PublicArticle };
        if (d.item) {
          setArticle(d.item);
          document.title = `${d.item.title} | SaDecBloom`;
        } else {
          setNotFound(true);
          document.title = 'Không tìm thấy bài viết | SaDecBloom';
        }
      })
      .catch(() => {
        setNotFound(true);
        document.title = 'Không tìm thấy bài viết | SaDecBloom';
      })
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container st-narrow">
          <Link to="/kien-thuc" className="st-link-secondary" style={{ marginBottom: '16px' }}>
            <span className="material-symbols-outlined" aria-hidden="true">
              arrow_back
            </span>
            <span>Quay lại Thư viện Kiến thức</span>
          </Link>

          {loading && (
            <p style={{ color: 'var(--st-muted)', fontSize: '14px' }}>
              Đang tải nội dung bài viết…
            </p>
          )}

          {!loading && notFound && (
            <div role="alert" className="st-alert-error">
              <h1 style={{ fontSize: '1.25rem', margin: '0 0 8px' }}>Không tìm thấy bài viết</h1>
              <p style={{ margin: 0 }}>
                Không tìm thấy bài viết hoặc bài viết chưa được phê duyệt.
              </p>
            </div>
          )}

          {article && (
            <article className="st-card-white">
              <span className="st-quote-chip">{article.claim_verification_status}</span>
              <h1
                className="st-section-title"
                style={{ marginTop: '14px', marginBottom: '12px' }}
              >
                {article.title}
              </h1>
              <p
                style={{
                  fontSize: '16px',
                  lineHeight: '25px',
                  color: 'var(--st-muted)',
                  paddingBottom: '16px',
                  margin: '0 0 18px',
                  borderBottom: '1px solid var(--st-border)',
                }}
              >
                {article.summary}
              </p>
              <div
                style={{
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.75,
                  fontSize: '15px',
                  color: 'var(--st-ink)',
                }}
              >
                {article.body_md}
              </div>
            </article>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}

export function AboutPage() {
  useEffect(() => {
    document.title = 'Về chúng tôi | SaDecBloom';
  }, []);
  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container st-narrow">
          <span className="st-eyebrow">VỀ SADECBLOOM</span>
          <h1 className="st-hero-title">
            Về <span className="st-italic">SaDecBloom</span>
          </h1>
          <div className="st-card-white" style={{ lineHeight: 1.75, fontSize: '15px' }}>
            <p style={{ marginTop: 0 }}>
              SaDecBloom là dự án phát triển công cụ chuẩn hóa báo giá sỉ chuyên biệt cho ngành hoa
              kiểng Việt Nam, bắt đầu từ làng hoa Sa Đéc theo lộ trình{' '}
              <strong>Service-first → Software-second → Network-third</strong>.
            </p>
            <p style={{ marginBottom: 0, color: 'var(--st-muted)' }}>
              Dự án hiện đang ở giai đoạn nghiên cứu thực địa và kiểm chứng giả thuyết (TEST). Chúng
              tôi không tuyên bố số liệu khách hàng chưa được xác minh.
            </p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export function ContactPage() {
  useEffect(() => {
    document.title = 'Liên hệ | SaDecBloom';
  }, []);
  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container st-narrow">
          <span className="st-eyebrow">LIÊN HỆ</span>
          <h1 className="st-hero-title">
            Liên hệ &amp; <span className="st-italic">Trạng thái pháp nhân</span>
          </h1>
          <div className="st-card-white" style={{ lineHeight: 1.75, fontSize: '15px' }}>
            <p style={{ marginTop: 0 }}>
              <strong>Trạng thái:</strong> Đang vận hành ở bản xem trước cục bộ (LOCAL PREVIEW).
            </p>
            <p style={{ color: 'var(--st-muted)' }}>
              Địa chỉ văn phòng, số điện thoại chính thức và thông tin đăng ký pháp nhân sẽ chỉ được
              công bố sau khi Founder hoàn tất xác minh và phê duyệt phát hành công khai.
            </p>
            <Link to="/dang-ky-thu-nghiem" className="st-btn-primary" style={{ marginTop: '8px' }}>
              Để lại thông tin quan tâm (Giả lập)
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export function PrivacyNoticePage() {
  useEffect(() => {
    document.title = 'Thông báo Quyền riêng tư (Dự thảo) | SaDecBloom';
  }, []);
  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container st-narrow">
          <span className="st-eyebrow">QUYỀN RIÊNG TƯ (DỰ THẢO)</span>
          <h1 className="st-section-title" style={{ marginBottom: '20px' }}>
            Thông báo Quyền riêng tư (Dự thảo xem trước — Chưa phải văn bản pháp lý chính thức)
          </h1>
          <div className="st-card-white">
            <ul className="st-compare-list">
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  verified_user
                </span>
                <span>
                  Chế độ hiện tại: <strong>SYNTHETIC_ONLY</strong>. Không thu thập dữ liệu cá nhân
                  thật của khách hàng.
                </span>
              </li>
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  verified_user
                </span>
                <span>
                  Không thu thập CCCD, tài khoản ngân hàng hay thông tin vượt quá mục đích liên hệ.
                </span>
              </li>
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  verified_user
                </span>
                <span>
                  Đồng ý nhận tin tiếp thị (marketing opt-in) luôn tách biệt và không bao giờ được
                  chọn sẵn.
                </span>
              </li>
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  verified_user
                </span>
                <span>
                  Không cài pixel quảng cáo bên thứ ba và không chuyển dữ liệu xuyên biên giới khi
                  chưa có phê duyệt pháp lý.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export function TermsPage() {
  useEffect(() => {
    document.title = 'Điều khoản sử dụng (Dự thảo) | SaDecBloom';
  }, []);
  return (
    <PublicLayout>
      <section className="st-subpage-band">
        <div className="st-container st-narrow">
          <span className="st-eyebrow">ĐIỀU KHOẢN THỬ NGHIỆM (DỰ THẢO)</span>
          <h1 className="st-section-title" style={{ marginBottom: '20px' }}>
            Điều khoản chương trình thử nghiệm (Dự thảo xem trước)
          </h1>
          <div className="st-card-white">
            <ul className="st-compare-list">
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  gavel
                </span>
                <span>
                  Chương trình khảo sát và đăng ký quan tâm không thu phí và không tạo nghĩa vụ hợp
                  đồng ràng buộc.
                </span>
              </li>
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  gavel
                </span>
                <span>
                  SaDecBloom không vận hành sàn giao dịch, không trung gian thanh toán và không cam
                  kết ngày phát hành thương mại.
                </span>
              </li>
              <li className="st-compare-item st-compare-item-new">
                <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                  gavel
                </span>
                <span>Mọi ví dụ báo giá trên trang web là dữ liệu giả lập (SYNTHETIC EXAMPLE).</span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
