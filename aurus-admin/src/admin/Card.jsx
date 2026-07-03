/* Card.jsx — React port of Shell.card. The reference left .adm-chdr/.adm-ctitle
   unstyled; we give the header light, design-system-consistent styling. */
export default function Card({ title, meta, children, style }) {
  return (
    <div className="adm-card" style={style}>
      <div
        className="adm-chdr"
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '12px 16px',
          borderBottom: '1px solid var(--border)',
          background: '#fafbfc',
        }}
      >
        <span
          className="adm-ctitle"
          style={{
            fontFamily: 'var(--mono)',
            fontSize: 10,
            letterSpacing: '.1em',
            textTransform: 'uppercase',
            color: 'var(--navy)',
            fontWeight: 700,
          }}
        >
          {title}
        </span>
        {meta && <span style={{ marginLeft: 'auto' }}>{meta}</span>}
      </div>
      {children}
    </div>
  )
}
