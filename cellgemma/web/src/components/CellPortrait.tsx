import { useEffect, useRef } from 'react';

// Original, deterministic illustration. It encodes no experimental measurements.
function drawCell(ctx: CanvasRenderingContext2D, light: boolean) {
  let seed = 193;
  const rand = () => {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  };
  const tau = 2 * Math.PI;
  const { sin, cos } = Math;
  const radius = (a: number) => 179 + 8 * sin(3 * a) + 10 * cos(4 * a + .2)
    + 6 * sin(5 * a + .6) + 3 * cos(13 * a) + 1.4 * cos(21 * a);
  const cyan = light ? '#007980' : '#70e9db';
  const blue = light ? '#0c5682' : '#63ade5';
  const pearl = light ? '#22869c' : '#d8fff7';
  const pink = light ? '#aa4138' : '#ffa693';
  const dot = (x: number, y: number, size: number, color: string, alpha: number) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, tau);
    ctx.fill();
  };
  function glow(x: number, y: number, r: number, color: string, alpha: number) {
    ctx.globalAlpha = alpha;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.save();
  ctx.clearRect(0, 0, 1060, 992);
  ctx.scale(2, 2);
  ctx.translate(265, 248);
  if (!light) ctx.globalCompositeOperation = 'screen';
  glow(-40, 35, 202, blue, .18);
  glow(42, -24, 215, cyan, .14);
  for (let i = 0; i < 80; i++) {
    const a = rand() * tau, r = radius(a) * .94;
    glow(cos(a) * r, sin(a) * r, 28 + rand() * 40, rand() > .35 ? cyan : blue, rand() * .1);
  }
  // Diffuse granules, then a set of uneven, closely spaced membrane contours.
  for (let i = 0; i < 21800; i++) {
    const a = rand() * tau, depth = rand();
    const r = radius(a) * Math.sqrt(1 - depth * depth);
    const x = r * cos(a), y = r * sin(a);
    const size = .22 + 1.2 * rand() ** 3;
    dot(x, y, size, rand() < .18 ? pearl : x - y > 0 ? cyan : blue, .09 + .65 * rand() ** 2);
  }
  for (let layer = 0; layer < 65; layer++) {
    const offset = (layer - 14) * .55;
    ctx.strokeStyle = layer % 4 === 0 ? pearl : layer < 10 ? cyan : blue;
    ctx.lineWidth = layer % 8 === 0 ? .9 : .4;
    ctx.globalAlpha = .15 * (1 - layer / 65);
    ctx.beginPath();
    for (let i = 0; i <= 460; i++) {
      const a = i / 460 * tau;
      const r = radius(a) - offset + 5.2 * sin(a * 6 + layer / 17) + 2.2 * sin(20 * a + layer * .2) + rand();
      ctx.lineTo(cos(a) * r, sin(a) * r);
    }
    ctx.closePath();
    ctx.stroke();
  }
  for (let i = 0; i < 58; i++) {
    const a = rand() * tau, r = 85 + rand() * 66;
    const x = cos(a) * r, y = sin(a) * r;
    const shade = rand() > .87 ? pink : rand() > .5 ? cyan : blue;
    const extent = 2 + rand() ** 2 * 10;
    glow(x, y, extent * 2.3, shade, .27);
    for (let j = 0; j < 52; j++) {
      const t = rand() * tau, d = extent * Math.sqrt(rand());
      dot(x + d * cos(t), y + d * sin(t), .35 + rand() * .76, shade, .12 + rand() * .7);
    }
  }
  ctx.translate(-22, 12);
  glow(0, 0, 108, blue, .34);
  for (let i = 0; i < 5300; i++) {
    const a = rand() * tau, t = rand(), r = (69 + 7 * sin(a * 3) + 3 * cos(9 * a)) * Math.sqrt(1 - t * t);
    const x = 1.07 * cos(a) * r, y = sin(a) * r;
    const accent = Math.hypot(x - 15, y + 22) < 19 || Math.hypot(x + 27, y - 25) < 11;
    dot(x, y, .28 + rand() * 1.1, accent ? pink : rand() > .75 ? pearl : blue, .15 + rand() * .65);
  }
  glow(16, -24, 34, pink, .45);
  ctx.translate(22, -12);
  for (let i = 0; i < 900; i++) {
    const a = rand() * tau, r = radius(a) + 5 + rand() ** 3 * 52;
    dot(cos(a) * r, sin(a) * r, .18 + rand() ** 3 * 1.25, rand() > .5 ? cyan : blue, .15 + rand() * .59);
  }
  ctx.restore();
}

export function CellPortrait() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const draw = () => drawCell(context, document.documentElement.dataset.theme === 'light');
    draw();
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return <canvas aria-hidden="true" ref={ref} width="1060" height="992"/>;
}
