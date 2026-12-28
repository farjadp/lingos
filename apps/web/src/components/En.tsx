/** English text inside a Persian page: its direction is set on its own. */
export default function En({
  children,
  block,
  className = "",
}: {
  children: React.ReactNode;
  block?: boolean;
  className?: string;
}) {
  const Tag = block ? "div" : "span";
  return (
    <Tag dir="ltr" lang="en" className={`en ${className}`}>
      {children}
    </Tag>
  );
}
