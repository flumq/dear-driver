const links = [
  { href: "/", label: "대시보드" },
  { href: "/analysis", label: "코스·주의시설" },
  { href: "/reports/diagnose", label: "진단지 만들기" },
  { href: "/reports/admin", label: "결과지 발급" },
  { href: "/reports", label: "결과지 조회" },
];

export default function ReportNav({ current }: { current: string }) {
  return (
    <nav className="page-links" aria-label="리포트 페이지">
      {links.map((link) =>
        link.href === current ? (
          <span key={link.href} aria-current="page">
            {link.label}
          </span>
        ) : (
          <a key={link.href} className="button secondary" href={link.href}>
            {link.label}
          </a>
        ),
      )}
    </nav>
  );
}
