import { Empty, Modal, PageHeader } from '../components/ui'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import {
  ALL_CAMPUS_MODULES,
  DEFAULT_CAMPUS_HOME_MODULES,
  getCampusModuleMeta,
  getSecondaryCampusModules,
  moveCampusModule,
  toggleCampusModule,
  type CampusModuleId
} from '../lib/campus-layout'

export type CampusModuleSummaryMap = Record<
  CampusModuleId,
  {
    desc: string
    badge?: string
    onOpen: () => void
  }
>

export function CampusMorePage(props: {
  homeModules: CampusModuleId[]
  summaries: CampusModuleSummaryMap
  onOpenCustomize: () => void
  onBack: () => void
}) {
  const secondaryIds = getSecondaryCampusModules(props.homeModules)

  return (
    <div className="dashboard">
      <PageHeader
        title="更多校园服务"
        sub={secondaryIds.length ? `${secondaryIds.length} 项收纳服务` : '全部服务已置顶到主页'}
        eyebrow="CAMPUS SERVICES"
        refreshing={false}
        onRefresh={props.onOpenCustomize}
        onBack={props.onBack}
        action={{
          icon: 'settings',
          label: '自定义校园主页',
          onClick: props.onOpenCustomize
        }}
      />

      {secondaryIds.length > 0 ? (
        <section className="llp-bento-grid" aria-label="二级菜单服务列表">
          {secondaryIds.map((id) => {
            const meta = getCampusModuleMeta(id)
            const summary = props.summaries[id]
            return (
              <button
                key={id}
                type="button"
                className="llp-bento-tile"
                onClick={() => {
                  haptic('light')
                  summary.onOpen()
                }}
              >
                <div className="llp-bento-head">
                  <span className={`llp-bento-ico is-${meta.tone}`} aria-hidden="true">
                    <Icon name={meta.icon} />
                  </span>
                  {summary.badge ? <span className="llp-bento-badge">{summary.badge}</span> : null}
                </div>
                <div className="llp-bento-copy">
                  <b>{meta.title}</b>
                  <small>{summary.desc}</small>
                </div>
              </button>
            )
          })}
        </section>
      ) : (
        <Empty
          title="所有校园服务都已放在主页"
          sub="点击下方按钮，可随时将不常用的服务移回此处保持主页简洁。"
          icon="grid"
        />
      )}

      <button
        type="button"
        className="softbtn"
        style={{ width: '100%' }}
        onClick={() => {
          haptic('light')
          props.onOpenCustomize()
        }}
      >
        <Icon name="settings" />
        <span>自定义校园主页显示项</span>
      </button>

      <p className="footer-note">未勾选展示在校园主页的服务会自动收纳在这里</p>
    </div>
  )
}

export function CampusCustomizeModal(props: {
  homeModules: CampusModuleId[]
  onChange: (next: CampusModuleId[]) => void
  onClose: () => void
}) {
  const secondaryIds = getSecondaryCampusModules(props.homeModules)

  return (
    <Modal title="自定义校园主页" onClose={props.onClose}>
      <p className="bodycopy" style={{ marginTop: 0, fontSize: 13, color: 'var(--muted)' }}>
        选择显示在「校园」一级主页的常用入口，未选中的服务会自动收纳到「更多校园服务」二级菜单。
      </p>

      <div className="group-label" style={{ marginTop: 12 }}>
        显示在校园主页（{props.homeModules.length} 项）
      </div>
      {props.homeModules.length > 0 ? (
        <div className="card" style={{ marginBottom: 14 }}>
          {props.homeModules.map((id, idx) => {
            const meta = getCampusModuleMeta(id)
            return (
              <div key={id} className="llp-custom-row">
                <span className={`llp-custom-ico is-${meta.tone}`} aria-hidden="true">
                  <Icon name={meta.icon} />
                </span>
                <div className="llp-custom-copy">
                  <b>{meta.title}</b>
                  <small>{meta.shortDesc}</small>
                </div>
                <div className="llp-custom-ops">
                  <button
                    type="button"
                    className="llp-mini-btn"
                    aria-label={`上移 ${meta.title}`}
                    disabled={idx === 0}
                    onClick={() => {
                      haptic('light')
                      props.onChange(moveCampusModule(props.homeModules, id, -1))
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="llp-mini-btn"
                    aria-label={`下移 ${meta.title}`}
                    disabled={idx === props.homeModules.length - 1}
                    onClick={() => {
                      haptic('light')
                      props.onChange(moveCampusModule(props.homeModules, id, 1))
                    }}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="llp-mini-btn is-remove"
                    aria-label={`移至二级菜单 ${meta.title}`}
                    onClick={() => {
                      haptic('light')
                      props.onChange(toggleCampusModule(props.homeModules, id))
                    }}
                  >
                    移出
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="card" style={{ padding: '12px 14px', fontSize: 12.5, color: 'var(--muted)', marginBottom: 14 }}>
          当前主页为空，点击下方任意服务即可置顶到主页。
        </div>
      )}

      <div className="group-label">收纳在二级菜单（{secondaryIds.length} 项）</div>
      {secondaryIds.length > 0 ? (
        <div className="card" style={{ marginBottom: 14 }}>
          {secondaryIds.map((id) => {
            const meta = getCampusModuleMeta(id)
            return (
              <div key={id} className="llp-custom-row">
                <span className={`llp-custom-ico is-${meta.tone}`} aria-hidden="true">
                  <Icon name={meta.icon} />
                </span>
                <div className="llp-custom-copy">
                  <b>{meta.title}</b>
                  <small>{meta.shortDesc}</small>
                </div>
                <button
                  type="button"
                  className="llp-mini-btn is-add"
                  aria-label={`添加到主页 ${meta.title}`}
                  onClick={() => {
                    haptic('light')
                    props.onChange(toggleCampusModule(props.homeModules, id))
                  }}
                >
                  + 主页
                </button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="card" style={{ padding: '12px 14px', fontSize: 12.5, color: 'var(--muted)', marginBottom: 14 }}>
          全部 {ALL_CAMPUS_MODULES.length} 项服务均已放在校园主页。
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <button
          type="button"
          className="softbtn"
          style={{ flex: 1 }}
          onClick={() => {
            haptic('light')
            props.onChange([...DEFAULT_CAMPUS_HOME_MODULES])
          }}
        >
          恢复默认
        </button>
        <button
          type="button"
          className="primary"
          style={{ flex: 1, marginTop: 0 }}
          onClick={props.onClose}
        >
          完成
        </button>
      </div>
    </Modal>
  )
}
