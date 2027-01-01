import { useId } from "react";
import { drawingOf, isWords, type MonthScene } from "@/lib/month-scene";

const scenes = new WeakMap<Element, MonthScene>();
/** What a drawing on the page was drawn from */
export const sceneOf = (el: Element) => scenes.get(el);

/**
 * A chart that goes by months, in its `<svg>`: what it's drawn from is also what its months go by when they change
 * (glide.ts), to the drawing of the same `name`. What's pointed at, and words that are about all of it, go beside it, not in it.
 */
export function MonthDrawing({ name, scene }: { name: string; scene: MonthScene }) {
  const id = useId().replace(/[^\w-]/g, "");
  return (
    <g
      data-months={name}
      ref={(el) => {
        if (el) scenes.set(el, scene);
      }}
    >
      {drawingOf(scene).map((d, i) => {
        if (isWords(d))
          return (
            <text key={`${d.key} ${i}`} data-key={d.key} x={d.x} y={d.y} textAnchor={d.anchor} fontSize={d.size} fontWeight={d.weight} fill={d.color}>
              {d.text}
            </text>
          );
        const fade = typeof d.fillAlpha === "object" ? d.fillAlpha : null;
        return (
          <g key={`${d.key} ${i}`}>
            {fade && (
              <linearGradient id={`${id}${i}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={fade.y1} y2={fade.y2}>
                <stop offset="0" stopColor={d.fill} stopOpacity={fade.from} />
                <stop offset="1" stopColor={d.fill} stopOpacity={fade.to} />
              </linearGradient>
            )}
            <path d={d.d} fill={fade ? `url(#${id}${i})` : (d.fill ?? "none")} fillOpacity={fade ? undefined : (d.fillAlpha as number | undefined)} stroke={d.stroke} strokeWidth={d.width} strokeDasharray={d.dash} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      })}
    </g>
  );
}
