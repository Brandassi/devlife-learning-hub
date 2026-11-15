import logo from "../../assets/brand/unigcb.png";

interface BrandLogoProps {
  // sidebar: the small mark above the navigation. auth: the large one on the login page.
  variant: "sidebar" | "auth";
}

// The Uni Grupo Casas Bahia logo, the one brand mark of the app (sidebar, login, browser tab). The image is the
// logo cropped to its content (assets/brand/unigcb.png; the original is images/unigcb.png) with a transparent
// background, so it sits on any surface. The product name stays available to screen readers.
export default function BrandLogo({ variant }: BrandLogoProps) {
  return (
    <span className={`brand-logo brand-logo--${variant}`}>
      <img className="brand-logo__image" src={logo} alt="Uni Grupo Casas Bahia / UniGCB" width={760} height={426} decoding="async" />

      <span className="visually-hidden">Uni Grupo Casas Bahia / UniGCB</span>
    </span>
  );
}
