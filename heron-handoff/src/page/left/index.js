import React from 'react'
import cn from 'classnames'
import { withTranslation } from 'react-i18next'
import { withGlobalContextConsumer } from 'contexts/GlobalContext'
import { CollapseButton } from 'components/utilities'
import Frames from './Frames'
import NestedFrames from './NestedFrames'
import Projects from './Projects'
import Components from './Components'
import './index.scss'

const getCurrentProjectId = () => {
  const match = window.location.pathname.match(/^\/p\/([^/]+)\//)
  if (!match) return ''
  try {
    return decodeURIComponent(match[1])
  } catch (err) {
    return match[1]
  }
}

class LeftPanel extends React.Component {
  state = {
    tabIndex: 0,
    projects: [],
    projectsLoaded: false
  }
  componentDidMount () {
    this.isMountedFlag = true
    fetch('/api/projects?details=1')
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('Failed to load projects'))))
      .then(data => {
        if (this.isMountedFlag) {
          this.setState({
            projects: data && Array.isArray(data.projects) ? data.projects : [],
            projectsLoaded: true
          })
        }
      })
      .catch(() => {
        if (this.isMountedFlag) {
          this.setState({ projectsLoaded: true })
        }
      })
  }
  componentWillUnmount () {
    this.isMountedFlag = false
  }
  handleTabClick = (index) => {
    const { tabIndex } = this.state
    if (tabIndex===index) return
    this.setState({ tabIndex: index })
  }

  render () {
    const {
      components,
      includeComponents,
      mode,
      isMock,
      pagedFrames,
      globalSettings,
      onSiderTransitionEnd,
      onFrameOrComponentChange,
      t
    } = this.props
    const { leftCollapse } = globalSettings
    const { tabIndex, projects, projectsLoaded } = this.state
    const currentProjectId = getCurrentProjectId()
    const currentProject = currentProjectId
      ? projects.find(project => project.id === currentProjectId) || null
      : null
    const hasProjectList = !!currentProject
    const waitingForProjects = !!currentProjectId && !projectsLoaded
    return (
      <div
        className={cn('main-left', {collapsed: leftCollapse})}
        onTransitionEnd={onSiderTransitionEnd}
      >
        <CollapseButton placement="left" />
        <div className="left-sider">
          {
            !!includeComponents &&
            <ul className="left-sider-tabs">
              <li
                className={cn({selected: tabIndex===0})}
                onClick={() => this.handleTabClick(0)}
              >{currentProjectId ? t('all frames') : t('pages')}</li>
              <li
                className={cn({selected: tabIndex===1})}
                onClick={() => this.handleTabClick(1)}
              >{t('components')}</li>
            </ul>
          }
          <div className={cn('left-sider-list', {'without-tab': !includeComponents})}>
            {
              waitingForProjects ?
              null :
              hasProjectList ?
              // Only show the current project's frames in the viewer sidebar.
              <Projects
                visible={tabIndex===0}
                projects={[currentProject]}
                currentProjectId={currentProjectId}
                onFrameChange={onFrameOrComponentChange}
              /> :
              // 此处不能使用 useNestedPages 判断，因为默认为 undefined 会进入后一个，导致出错中断
              Array.isArray(pagedFrames) ?
              <NestedFrames
                visible={tabIndex===0}
                pagedFrames={pagedFrames}
                mode={mode}
                isMock={isMock}
                onSelect={onFrameOrComponentChange}
              /> :
              <Frames
                visible={tabIndex===0}
                pagedFrames={pagedFrames}
                mode={mode}
                isMock={isMock}
                onFrameChange={onFrameOrComponentChange}
              />
            }
            {
              !!includeComponents &&
              <Components
                visible={tabIndex===1}
                components={components}
                mode={mode}
                isMock={isMock}
                onComponentChange={onFrameOrComponentChange}
              />
            }
          </div>
        </div>
      </div>
    )
  }
}

export default withTranslation('left')(withGlobalContextConsumer(LeftPanel))
