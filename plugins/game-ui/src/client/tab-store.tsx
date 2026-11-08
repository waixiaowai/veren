/**
 * The plugin store tab: the public offer catalogue, the player's licenses, and the
 * selected offer's detail. The server lists only public offers, so a draft can never
 * appear here; a license of a delisted offer stays listed even though its detail is
 * no longer publicly listable.
 *
 * 插件商店页签：公开商品目录、玩家授权，以及所选商品的详情。服务端只列公开商品，因此草稿绝不会出现在这里；
 * 已下架商品的授权仍留在列表中，尽管其实情已不可公开读取。
 *
 * @module @veren/game-ui/client/tab-store
 */

import { useState } from 'react'
import { EmptyLine, Section, Th, type PanelCopy } from './controls.tsx'
import { useLoad } from './use-load.ts'
import { StoreDetail } from './store-detail.tsx'
import type { PluginGateway } from './plugin-gateway.ts'
import type { LicenseGrant, PluginCard } from './plugin-types.ts'
import type { PersonRow } from './types.ts'

/** The props of the plugin store tab. 插件商店页签的 props。 */
export interface StoreTabProps {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  /** The bound player, used to key the license read. 绑定的玩家，用于标记授权读取。 */
  readonly personId: string
  /** The host person directory, used to show an author's display name. 宿主人物目录，用于显示作者名。 */
  readonly persons: readonly PersonRow[]
}

/** The display name of one person id. 一个 person id 的显示名。 */
function nameOf(persons: readonly PersonRow[], personId: string): string {
  return persons.find(person => person.id === personId)?.name ?? personId
}

/** One row of the public catalogue; its title opens the detail. 公开目录的一行；标题打开详情。 */
function OfferRow(props: {
  readonly t: PanelCopy
  readonly offer: PluginCard
  readonly author: string
  readonly open: () => void
}): React.JSX.Element {
  return (
    <tr>
      <td><button className="game-link" onClick={props.open}>{props.offer.title}</button></td>
      <td>{props.author}</td>
      <td>{props.offer.currentVersion || '—'}</td>
      <td>{`${String(props.offer.priceVc)} ${props.t('vc')}`}</td>
      <td>{props.offer.versionCount}</td>
    </tr>
  )
}

/** The catalogue table. 目录表。 */
function OfferTable(props: {
  readonly t: PanelCopy
  readonly offers: readonly PluginCard[]
  readonly persons: readonly PersonRow[]
  readonly open: (name: string) => void
}): React.JSX.Element {
  if (props.offers.length === 0) return <EmptyLine text={props.t('emptyOffers')} />
  return (
    <table className="game-table">
      <thead><tr>
        <Th>{props.t('pluginTitle')}</Th><Th>{props.t('author')}</Th><Th>{props.t('currentVersion')}</Th>
        <Th>{props.t('price')}</Th><Th>{props.t('versionCount')}</Th>
      </tr></thead>
      <tbody>
        {props.offers.map(offer => (
          <OfferRow key={offer.name} t={props.t} offer={offer} author={nameOf(props.persons, offer.authorPerson)}
            open={() => props.open(offer.name)} />
        ))}
      </tbody>
    </table>
  )
}

/** The stable React key of one license: its id, or person+offer+version on a legacy row. 一条授权的稳定 React key：优先 id，旧行用 person+offer+version。 */
function licenseKeyOf(license: LicenseGrant): string {
  return license.licenseId === undefined || license.licenseId === ''
    ? `${license.personId}:${license.offerName}:${license.version}`
    : license.licenseId
}

/** The player's licenses; one row opens the offer when it is still publicly listable. 玩家授权；商品仍公开可读时可打开。 */
function LicenseSection(props: {
  readonly t: PanelCopy
  readonly licenses: readonly LicenseGrant[]
  readonly offers: readonly PluginCard[]
  readonly open: (name: string) => void
}): React.JSX.Element {
  return (
    <Section title={props.t('myLicenses')}>
      {props.licenses.length === 0 ? <EmptyLine text={props.t('noLicenses')} /> : (
        <table className="game-table">
          <thead><tr><Th>{props.t('pluginTitle')}</Th><Th>{props.t('licensedVersion')}</Th><Th>{props.t('tools')}</Th></tr></thead>
          <tbody>
            {props.licenses.map(license => (
              <tr key={licenseKeyOf(license)}>
                <td>
                  <button className="game-link" onClick={() => props.open(license.offerName)}>
                    {props.offers.find(offer => offer.name === license.offerName)?.title ?? license.offerName}
                  </button>
                </td>
                <td>{license.version}</td>
                <td>{license.scope.tools.map(tool => tool.name).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

/** The plugin store tab body. 插件商店页签主体。 */
export function StoreTab(props: StoreTabProps): React.JSX.Element {
  const offers = useLoad(async () => await props.gateway.listOffers(), `offers:${props.personId}`, props.t)
  const licenses = useLoad(async () => await props.gateway.licenses(), `licenses:${props.personId}`, props.t)
  const [selected, setSelected] = useState('')
  const refresh = async (): Promise<void> => {
    await Promise.all([offers.reload(), licenses.reload()])
  }
  if ((offers.busy || licenses.busy) && offers.data === undefined) return <p className="game-muted">{props.t('loading')}</p>
  if (offers.failure !== '') return <p className="game-status-failed" role="alert">{offers.failure}</p>
  const rows = offers.data ?? []
  return (
    <div>
      <Section title={props.t('pluginStore')}>
        <OfferTable t={props.t} offers={rows} persons={props.persons} open={setSelected} />
      </Section>
      <LicenseSection t={props.t} licenses={licenses.data ?? []} offers={rows} open={setSelected} />
      {selected === '' ? null : (
        <StoreDetail t={props.t} gateway={props.gateway} offerName={selected} persons={props.persons}
          offers={rows} licenses={licenses.data ?? []} onChanged={refresh} />
      )}
    </div>
  )
}
