/* PageHead.jsx — React port of Shell.pageHead: eyebrow + title (+ optional
   italic em) + subtitle, with an optional right-aligned actions slot. */
export default function PageHead({ eyebrow, title, em, sub, actions }) {
  return (
    <div className="dk-headline">
      <div className="dk-headline-left">
        {eyebrow && <div className="dk-eyebrow">{eyebrow}</div>}
        <h1 className="dk-title">
          {title}
          {em && <em> {em}</em>}
        </h1>
        {sub && <div className="dk-subtitle">{sub}</div>}
      </div>
      {actions && <div className="ph-actions">{actions}</div>}
    </div>
  )
}
