import Link from "next/link";

export function Logo({ style }: { style?: React.CSSProperties }) {
  return (
    <Link className="logo" href="/" style={style}>
      <span className="logo-mark">BB</span>BBpay
    </Link>
  );
}
