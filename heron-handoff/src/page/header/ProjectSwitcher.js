import React from 'react'
import { withTranslation } from 'react-i18next'

// Project pages are served at /p/<projectId>/; other pages (home, offline
// exports) have no project id and should not show the switcher.
const getProjectIdFromPath = () => {
  const match = window.location.pathname.match(/^\/p\/([^/]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

class ProjectSwitcher extends React.Component {
  constructor(props) {
    super(props)
    this.projectId = getProjectIdFromPath()
    this.state = { projects: [], loading: !!this.projectId, failed: false }
  }
  componentDidMount() {
    if (!this.projectId) return
    fetch('/api/projects')
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(data => {
        this.setState({ projects: (data && data.projects) || [], loading: false })
      })
      .catch(() => this.setState({ loading: false, failed: true }))
  }
  handleChange = e => {
    const id = e.target.value
    if (id && id !== this.projectId) {
      window.location.href = `/p/${encodeURIComponent(id)}/`
    }
  }
  render() {
    const { t, documentName } = this.props
    const { projects, loading, failed } = this.state
    if (!this.projectId) return null
    const hasCurrent = projects.some(project => project.id === this.projectId)
    return (
      <div className="header-project-switcher" title={t('switch project')}>
        <select
          value={this.projectId}
          onChange={this.handleChange}
          disabled={loading || failed}
        >
          {loading && <option value={this.projectId}>{t('loading projects')}</option>}
          {failed && <option value={this.projectId}>{t('projects load failed')}</option>}
          {!loading && !failed && !hasCurrent && (
            <option value={this.projectId}>{documentName || this.projectId}</option>
          )}
          {!loading && !failed && projects.map(project => (
            <option value={project.id} key={project.id}>
              {project.name || project.id}
            </option>
          ))}
        </select>
      </div>
    )
  }
}

export default withTranslation('header')(ProjectSwitcher)