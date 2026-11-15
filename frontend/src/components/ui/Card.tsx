import { colors } from "../../theme";

interface CardProps {
  children: React.ReactNode;
  id?: string;
  style?: React.CSSProperties;
}

export default function Card({
  children,
  id,
  style,
}: CardProps) {
  return (
    <div
      id={id}
      style={{
        background: colors.card,
        border: `1px solid ${colors.hover}`,
        borderRadius: "24px",
        padding: "24px",
        width: "100%",
        ...style,
      }}
    >
      {children}
    </div>
  );
}