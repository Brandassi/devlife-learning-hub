import { colors } from "../../theme";

interface CardProps {
  children: React.ReactNode;
  id?: string;
  fitContent?: boolean;
  style?: React.CSSProperties;
}

export default function Card({
  children,
  id,
  fitContent = false,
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
        width: fitContent ? "fit-content" : "100%",
        maxWidth: fitContent ? "100%" : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}