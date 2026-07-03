/* PlaceholderPage.jsx — stand-in for rail destinations that don't yet have a
   ported page (Command center, Clients, Billing, Usage, etc.). */
import Icon from './Icon.jsx'
import PageHead from './PageHead.jsx'

export default function PlaceholderPage({ title }) {
  return (
    <>
      <PageHead eyebrow="Coming soon" title={title} />
      <div className="adm-card">
        <div className="adm-empty">
          <div className="ei">
            <Icon name="box" size={24} />
          </div>
          <h3>{title} isn’t built yet</h3>
          <p>This section of the Aurus admin hasn’t been ported to React yet.</p>
        </div>
      </div>
    </>
  )
}
