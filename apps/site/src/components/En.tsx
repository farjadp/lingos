/** English inside the Persian page. It sets its own direction and language. */
export default function En({ as: Tag = "span", className = "", children }: {
  as?: "span" | "p";
  className?: string;
  children: React.ReactNode;
}) {
  return <Tag dir="ltr" lang="en" className={`en ${className}`.trim()}>{children}</Tag>;
}
