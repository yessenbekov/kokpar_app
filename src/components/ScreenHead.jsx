/** One header for every menu screen: back, title, and whatever the screen shows on the right. */
export function ScreenHead({ title, backLabel, onBack, children }) {
  return (
    <header className="sh">
      <button type="button" className="sh-back" onClick={onBack} aria-label={backLabel}>‹</button>
      <h2>{title}</h2>
      {children && <div className="sh-right">{children}</div>}
    </header>
  );
}

export function CoinChip({ coins, onClick, label }) {
  const value = new Intl.NumberFormat("ru-RU").format(coins ?? 0);
  if (!onClick) return <span className="coin-chip">{value}<i /></span>;
  return <button type="button" className="coin-chip" onClick={onClick} aria-label={label}>{value}<i /></button>;
}
