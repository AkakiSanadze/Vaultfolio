import { AssetSummary } from '../core/models';
import { formatPercentage } from '../core/decimal';

const COLOR_PALETTE: Record<string, string> = {
  bitcoin: '#F7931A',
  ethereum: '#627EEA',
  solana: '#14F195',
  binancecoin: '#F3BA2F',
  ripple: '#346AA9',
  cardano: '#0033AD',
  dogecoin: '#C2A633',
  'avalanche-2': '#E84142',
  chainlink: '#375BD2',
  polkadot: '#E6007A',
  cosmos: '#6F76D9',
  sui: '#4DA2FF',
  'venice-token': '#A259FF',
  diem: '#F5AC37',
  'usd-coin': '#2775CA',
  usdc: '#2775CA',
  'ethereum-base': '#0052FF',
  'usd-coin-base': '#0052FF',
  tether: '#26A17B',
  usdt: '#26A17B',
  usd: '#238636',
  eur: '#2B579A',
  gbp: '#5C2D91',
};

const FALLBACK_COLORS = [
  '#58A6FF',
  '#3FB950',
  '#D29922',
  '#F85149',
  '#BC8CFF',
  '#79C0FF',
  '#7EE787',
  '#FFA657',
  '#FF7B72',
  '#D2A8FF',
];

export function getAssetColor(assetId: string, index: number): string {
  if (COLOR_PALETTE[assetId.toLowerCase()]) {
    return COLOR_PALETTE[assetId.toLowerCase()];
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

export interface ChartSegment {
  assetId: string;
  symbol: string;
  name: string;
  value: number;
  percentage: number;
  color: string;
  startAngle: number;
  endAngle: number;
}

export class DonutChart {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private segments: ChartSegment[] = [];
  private hoveredIndex: number = -1;
  private isMasked: boolean = false;
  private defaultCenterSymbol: string = '—';
  private onHoverCallback?: (segment: ChartSegment | null) => void;
  private readonly themeChangeHandler: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    onHover?: (segment: ChartSegment | null) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not get 2D canvas context');
    this.ctx = context;
    this.onHoverCallback = onHover;
    this.themeChangeHandler = () => {
      this.draw();
    };

    this.initEvents();
  }

  public destroy(): void {
    window.removeEventListener('vaultfolio_theme_changed', this.themeChangeHandler);
  }

  private initEvents(): void {
    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.checkHover(x, y);
    });

    this.canvas.addEventListener('mouseleave', () => {
      if (this.hoveredIndex !== -1) {
        this.hoveredIndex = -1;
        this.draw();
        if (this.onHoverCallback) this.onHoverCallback(null);
      }
    });

    window.addEventListener('vaultfolio_theme_changed', this.themeChangeHandler);
  }

  private checkHover(x: number, y: number): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const centerX = width / 2;
    const centerY = height / 2;

    const dx = x - centerX;
    const dy = y - centerY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    const outerRadius = Math.min(centerX, centerY) * 0.88;
    const innerRadius = outerRadius * 0.65;

    if (distance < innerRadius || distance > outerRadius + 6) {
      if (this.hoveredIndex !== -1) {
        this.hoveredIndex = -1;
        this.draw();
        if (this.onHoverCallback) this.onHoverCallback(null);
      }
      return;
    }

    let angle = Math.atan2(dy, dx);
    if (angle < 0) angle += 2 * Math.PI;

    const foundIdx = this.segments.findIndex(
      (seg) => angle >= seg.startAngle && angle <= seg.endAngle
    );

    if (foundIdx !== this.hoveredIndex) {
      this.hoveredIndex = foundIdx;
      this.draw();
      if (this.onHoverCallback) {
        this.onHoverCallback(foundIdx >= 0 ? this.segments[foundIdx] : null);
      }
    }
  }

  public updateData(assets: AssetSummary[], totalValue: string, isMasked = false): void {
    const total = parseFloat(totalValue) || 0;
    this.segments = [];
    this.isMasked = isMasked;
    this.defaultCenterSymbol = assets.length > 0 ? assets[0].symbol : '—';

    if (total <= 0 || assets.length === 0) {
      this.drawEmpty();
      return;
    }

    let currentAngle = 0;

    assets.forEach((asset, idx) => {
      const val = parseFloat(asset.totalValue) || 0;
      if (val <= 0) return;

      const pct = (val / total) * 100;
      const angleSpan = (val / total) * (2 * Math.PI);
      const startAngle = currentAngle;
      const endAngle = currentAngle + angleSpan;
      currentAngle = endAngle;

      this.segments.push({
        assetId: asset.assetId,
        symbol: asset.symbol,
        name: asset.name,
        value: val,
        percentage: pct,
        color: getAssetColor(asset.assetId, idx),
        startAngle,
        endAngle,
      });
    });

    this.draw();
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;

    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;

    this.ctx.resetTransform();
    this.ctx.scale(dpr, dpr);
    this.ctx.clearRect(0, 0, width, height);

    const centerX = width / 2;
    const centerY = height / 2;
    const baseOuterRadius = Math.min(centerX, centerY) * 0.85;
    const innerRadius = baseOuterRadius * 0.65;

    if (this.segments.length === 0) {
      this.drawEmpty();
      return;
    }

    const computed = getComputedStyle(document.documentElement);
    const strokeColor = computed.getPropertyValue('--bg-surface-1').trim() || '#10141d';

    this.segments.forEach((seg, idx) => {
      const isHovered = idx === this.hoveredIndex;
      const outerRadius = isHovered ? baseOuterRadius + 4 : baseOuterRadius;

      this.ctx.beginPath();
      this.ctx.arc(centerX, centerY, outerRadius, seg.startAngle, seg.endAngle);
      this.ctx.arc(centerX, centerY, innerRadius, seg.endAngle, seg.startAngle, true);
      this.ctx.closePath();

      this.ctx.fillStyle = seg.color;
      this.ctx.fill();

      // Divider stroke between slices (adapts to current theme)
      this.ctx.strokeStyle = strokeColor;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
    });

    // Center text
    const centerText = document.getElementById('chart-center-val');
    const centerSub = document.getElementById('chart-center-sub');

    if (centerText && centerSub) {
      if (this.hoveredIndex >= 0 && this.segments[this.hoveredIndex]) {
        const h = this.segments[this.hoveredIndex];
        centerText.textContent = formatPercentage(h.percentage, this.isMasked, false);
        centerSub.textContent = h.symbol;
      } else {
        centerText.textContent = this.defaultCenterSymbol;
        centerSub.textContent = 'Top Asset';
      }
    }
  }

  private drawEmpty(): void {
    const dpr = window.devicePixelRatio || 1;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;

    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;

    this.ctx.resetTransform();
    this.ctx.scale(dpr, dpr);
    this.ctx.clearRect(0, 0, width, height);

    const centerX = width / 2;
    const centerY = height / 2;
    const outerRadius = Math.min(centerX, centerY) * 0.85;
    const innerRadius = outerRadius * 0.65;

    this.ctx.beginPath();
    this.ctx.arc(centerX, centerY, outerRadius, 0, 2 * Math.PI);
    this.ctx.arc(centerX, centerY, innerRadius, 2 * Math.PI, 0, true);
    this.ctx.closePath();

    const computed = getComputedStyle(document.documentElement);
    const emptyFill = computed.getPropertyValue('--bg-surface-3').trim() || '#1e2634';
    this.ctx.fillStyle = emptyFill;
    this.ctx.fill();
  }
}
