/** V9 ikon sprite'ı — birebir. */
export function Sprite() {
  return (
    <svg aria-hidden="true" style={{ position: "absolute", width: 0, height: 0 }}>
      <defs>
        <symbol id="search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></symbol>
        <symbol id="user" viewBox="0 0 24 24"><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></symbol>
        <symbol id="bag" viewBox="0 0 24 24"><path d="M4 8h16l1 13H3L4 8Z M8 8V6a4 4 0 0 1 8 0v2" /></symbol>
        <symbol id="heart" viewBox="0 0 24 24"><path d="M12 21 3.8 12.9A5.3 5.3 0 0 1 12 6.3a5.3 5.3 0 0 1 8.2 6.6L12 21Z" /></symbol>
        <symbol id="menu" viewBox="0 0 24 24"><path d="M3 7h18M3 12h18M3 17h12" /></symbol>
        <symbol id="home" viewBox="0 0 24 24"><path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z" /></symbol>
      </defs>
    </svg>
  );
}

export function Ico({ id }: { id: "search" | "user" | "bag" | "heart" | "menu" | "home" }) {
  return <svg className="ico"><use href={`#${id}`} /></svg>;
}

export function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v6M14 10v6" />
    </svg>
  );
}
