import React, { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import cn from 'classnames'
import { ChevronDown, X } from 'react-feather'
import { withTranslation } from 'react-i18next'
import './projects.scss'

function findInitialSelection (projects, currentProjectId) {
  const currentProject = projects.find(project => project.id === currentProjectId)
  if (!currentProject) return null
  let requestedId = ''
  try {
    requestedId = new URLSearchParams(window.location.search).get('frame') || ''
  } catch (err) {
    requestedId = ''
  }
  const pages = currentProject.pages || []
  let requested = null
  let first = null
  pages.forEach(page => {
    (page.frames || []).forEach(frame => {
      if (!first) first = { project: currentProject, page, frame }
      if (requestedId && frame.id === requestedId) {
        requested = { project: currentProject, page, frame }
      }
    })
  })
  return requested || first
}

function syncFrameParam (frameId) {
  try {
    const url = new URL(window.location.href)
    url.searchParams.set('frame', frameId)
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  } catch (err) {
    // history API unavailable; deep-link param is a convenience only.
  }
}

const Projects = function ({ visible, projects, currentProjectId, onFrameChange, t }) {
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState({})
  const [selected, setSelected] = useState(null)
  const initialised = useRef(false)

  const sortedProjects = useMemo(() => {
    const current = projects.find(project => project.id === currentProjectId)
    const rest = projects.filter(project => project.id !== currentProjectId)
    return current ? [current, ...rest] : rest
  }, [projects, currentProjectId])

  useEffect(() => {
    if (initialised.current) return
    const initial = findInitialSelection(sortedProjects, currentProjectId)
    if (!initial) return
    initialised.current = true
    setSelected({
      projectId: initial.project.id,
      frameId: initial.frame.id
    })
    onFrameChange && onFrameChange(initial.frame.id, initial.frame.image, initial.page.id)
  }, [sortedProjects, currentProjectId, onFrameChange])

  const normalizedQuery = query.trim().toLowerCase()

  const toggleProject = projectId => {
    setCollapsed(prev => ({ ...prev, [projectId]: !prev[projectId] }))
  }

  const handleCurrentFrameSelect = (e, project, page, frame) => {
    const modifiedClick = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0
    if (project.id !== currentProjectId) return
    if (modifiedClick) return
    e.preventDefault()
    setSelected({ projectId: project.id, frameId: frame.id })
    onFrameChange && onFrameChange(frame.id, frame.image, page.id)
    syncFrameParam(frame.id)
  }

  return (
    <Fragment>
      <div className={cn('list-filter', { hide: !visible })}>
        <input
          className="input"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.keyCode === 27) setQuery('')
          }}
          placeholder={t('search frames')}
        />
        {
          query &&
          <X size={14} className="filter-clear" onClick={() => setQuery('')}/>
        }
      </div>
      <ul className={cn('list-container projects', { hide: !visible })}>
        {
          sortedProjects.map(project => {
            const projectMatches = !!normalizedQuery && project.name.toLowerCase().includes(normalizedQuery)
            const pages = (project.pages || [])
              .map(page => {
                const pageMatches = projectMatches || page.name.toLowerCase().includes(normalizedQuery)
                const frames = !normalizedQuery || pageMatches
                  ? (page.frames || [])
                  : (page.frames || []).filter(frame => frame.name.toLowerCase().includes(normalizedQuery))
                return { ...page, frames }
              })
              .filter(page => page.frames.length)
            if (!pages.length) return null
            const projectFrameCount = (project.pages || []).reduce(
              (sum, page) => sum + (page.frames || []).length,
              0
            )
            const isCurrent = project.id === currentProjectId
            const isCollapsed = !normalizedQuery && !!collapsed[project.id]
            return (
              <li key={project.id} className={cn('projects-group', { 'projects-group-current': isCurrent })}>
                <h3
                  className="projects-group-title"
                  title={project.name}
                  onClick={() => toggleProject(project.id)}
                >
                  <span className="projects-group-name">{project.name}</span>
                  {
                    isCurrent &&
                    <span className="projects-current-tag">{t('current')}</span>
                  }
                  <span className="projects-group-count">{projectFrameCount}</span>
                  <ChevronDown
                    size={14}
                    className={cn('projects-group-chevron', { collapsed: isCollapsed })}
                  />
                </h3>
                {
                  !isCollapsed &&
                  pages.map(page => (
                    <div key={page.id} className="projects-page">
                      <h4 title={page.name}>{page.name}</h4>
                      <ul className="projects-page-frames">
                        {
                          page.frames.map(frame => {
                            const href = `/p/${encodeURIComponent(project.id)}/?frame=${encodeURIComponent(frame.id)}`
                            const isSelected = !!selected && selected.projectId === project.id && selected.frameId === frame.id
                            return (
                              <li key={frame.id}>
                                <a
                                  className={cn('list-item', { selected: isSelected })}
                                  href={href}
                                  title={frame.name}
                                  onClick={e => handleCurrentFrameSelect(e, project, page, frame)}
                                >
                                  <div
                                    className="item-thumbnail"
                                    style={{ backgroundImage: `url("${frame.image}")` }}
                                  />
                                  <span>{frame.name}</span>
                                </a>
                              </li>
                            )
                          })
                        }
                      </ul>
                    </div>
                  ))
                }
              </li>
            )
          })
        }
        {
          !sortedProjects.some(project => {
            const projectMatches = !!normalizedQuery && project.name.toLowerCase().includes(normalizedQuery)
            return (project.pages || []).some(page => {
              const pageMatches = projectMatches || page.name.toLowerCase().includes(normalizedQuery)
              return pageMatches || (page.frames || []).some(frame => frame.name.toLowerCase().includes(normalizedQuery))
            })
          }) &&
          <li className="projects-empty">{t('no frames found')}</li>
        }
      </ul>
    </Fragment>
  )
}

export default withTranslation('left')(Projects)
