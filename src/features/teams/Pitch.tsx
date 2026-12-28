import type { CSSProperties, ReactNode } from "react";
import type { FieldShape, FieldType } from "../../domain/types";
import styles from "./Pitch.module.css";

type FieldDrawing = Pick<FieldType, "width" | "height" | "shapes">;

const pct = (value: number, total: number) => `${(value / total) * 100}%`;

/**
 * Tudo em %, para o campo se ajustar à altura da tela. O raio usa a diagonal
 * (é a referência do SVG para %), então os círculos continuam redondos.
 */
function Shape({ shape, field: { width: w, height: h } }: { shape: FieldShape; field: FieldDrawing }) {
  switch (shape.kind) {
    case "line":
      return <line x1={pct(shape.x1, w)} y1={pct(shape.y1, h)} x2={pct(shape.x2, w)} y2={pct(shape.y2, h)} />;
    case "rect":
      return <rect x={pct(shape.x, w)} y={pct(shape.y, h)} width={pct(shape.width, w)} height={pct(shape.height, h)} />;
    case "circle":
      return (
        <circle
          cx={pct(shape.cx, w)}
          cy={pct(shape.cy, h)}
          r={pct(shape.r, Math.sqrt((w * w + h * h) / 2))}
          className={shape.filled ? styles.dot : undefined}
        />
      );
    case "path":
      return (
        <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" overflow="visible">
          <path d={shape.d} />
        </svg>
      );
  }
}

type Props = { field: FieldDrawing; half?: boolean; className?: string; style?: CSSProperties; children: ReactNode };

/** O gramado. Com `half`, mostra só a metade de baixo. */
export function Pitch({ field, half, className = "", style, children }: Props) {
  return (
    <div className={`${styles.pitch} ${half ? styles.half : ""} ${className}`} style={style}>
      <div className={styles.clip}>
        <svg className={styles.lines} aria-hidden="true">
          {field.shapes.map((shape, i) => (
            <Shape key={i} shape={shape} field={field} />
          ))}
        </svg>
      </div>
      {children}
    </div>
  );
}
