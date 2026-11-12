import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { AnchorHTMLAttributes } from "react";
import { Link } from "react-router-dom";
import type { LinkProps } from "react-router-dom";

// The one button of the app. Every action goes through it; the look lives in
// the shared `.btn` styles (index.css), so a variant only picks tones and no
// style is ever generated per button.
//
//   primary   the main action of a screen            (accent)
//   success   a completed or mastered state          (success)
//   warning   something waiting for review           (warning)
//   neutral   secondary and navigation actions
//   danger    destructive actions                    (danger)
//
// subtle is the quietest version (tone and border only, no ring, shine or
// glow): use it where buttons must not compete with the content, like the
// graph. Icon-only buttons (size="icon") must be given an aria-label.

export type ButtonVariant =
  | "primary"
  | "success"
  | "warning"
  | "neutral"
  | "danger";

export type ButtonSize = "md" | "sm" | "icon";

interface ButtonOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  subtle?: boolean;
  fullWidth?: boolean;
  className?: string;
  children?: ReactNode;
}

type NativeButtonProps = ButtonOptions &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonOptions> & {
    to?: undefined;
    href?: undefined;
  };

// With `to` it renders a router link that looks like a button.
type LinkButtonProps = ButtonOptions &
  Omit<LinkProps, keyof ButtonOptions> & { href?: undefined };

// With `href` it renders a plain anchor, for addresses outside the app.
type AnchorButtonProps = ButtonOptions &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof ButtonOptions> & {
    to?: undefined;
    href: string;
  };

export type ButtonProps = NativeButtonProps | LinkButtonProps | AnchorButtonProps;

function getClassName({
  variant = "neutral",
  size = "md",
  subtle = false,
  fullWidth = false,
  className,
}: ButtonOptions): string {
  return [
    "btn",
    `btn--${variant}`,
    size !== "md" && `btn--${size}`,
    subtle && "btn--subtle",
    fullWidth && "btn--block",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export default function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, subtle, fullWidth, className, children, ...anchor } =
      props;

    return (
      <a
        {...anchor}
        className={getClassName({ variant, size, subtle, fullWidth, className })}
      >
        {children}
      </a>
    );
  }

  if (props.to !== undefined) {
    const { variant, size, subtle, fullWidth, className, children, ...link } =
      props;

    return (
      <Link
        {...link}
        className={getClassName({ variant, size, subtle, fullWidth, className })}
      >
        {children}
      </Link>
    );
  }

  const {
    variant,
    size,
    subtle,
    fullWidth,
    className,
    children,
    type = "button",
    ...button
  } = props;

  return (
    <button
      {...button}
      type={type}
      className={getClassName({ variant, size, subtle, fullWidth, className })}
    >
      {children}
    </button>
  );
}
