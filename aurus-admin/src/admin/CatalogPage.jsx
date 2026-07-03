/* CatalogPage.jsx — React port of reference/00.aadmin/catalog.html.
   The Aurus product line as offered to prospects, with starting prices and a
   shortcut into each product's packages. */
import Icon from './Icon.jsx'
import PageHead from './PageHead.jsx'
import { Store, setProduct, money } from './adminStore.js'
import { navigate } from './router.js'

export default function CatalogPage() {
  const products = Store.products()

  function viewPackages(pid) {
    setProduct(pid)
    navigate('packages')
  }

  return (
    <>
      <PageHead
        eyebrow="Platform"
        title="Solution catalog"
        sub="The Aurus product line as offered to prospects — the same spine that drives provisioning, with starting prices per product."
      />

      <div className="adm-pkg-grid">
        {products.map((p) => {
          const pkgs = Store.packages(p.id)
          const pro = pkgs.find((k) => k.tier === 'pro')
          return (
            <div className="adm-pkg" key={p.id}>
              <div className="adm-pkg-hd" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 9,
                    display: 'grid',
                    placeItems: 'center',
                    background: p.color + '1a',
                    color: p.color,
                  }}
                >
                  <Icon name={p.icon} size={19} />
                </span>
                <div>
                  <div className="adm-pkg-name" style={{ fontSize: 17 }}>
                    {p.name}
                  </div>
                  <div className="adm-muted">{p.tagline}</div>
                </div>
              </div>
              <div className="adm-pkg-price">
                <div className="adm-muted">from</div>
                <div className="adm-pkg-amt">
                  {pro ? money(pro.priceMonthly) : '—'}
                  <small>/mo</small>
                </div>
              </div>
              <div className="adm-pkg-feats">
                {pkgs.map((k) => (
                  <div className="adm-pkg-feat" key={k.id}>
                    <Icon name="package" size={13} />
                    {k.name} — {k.priceMonthly ? money(k.priceMonthly) + '/mo' : 'free trial'}
                  </div>
                ))}
                <div style={{ marginTop: 10 }}>
                  <button
                    className="dk-btn"
                    style={{ width: '100%' }}
                    onClick={() => viewPackages(p.id)}
                  >
                    View packages
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
