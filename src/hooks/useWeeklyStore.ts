import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { createDemoData, normalizeAppData } from '../lib/week'
import { loadFromIdb, maybeAutoSnapshot, saveToIdb } from '../lib/storage'
import type { AppData } from '../types'

const STORAGE_KEY = 'huanloop-weekly-v1'

function readLocalMirror(): AppData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const normalized = normalizeAppData(JSON.parse(saved))
      if (normalized) return normalized
    }
  } catch {
    // A malformed local mirror should not block startup.
  }
  return createDemoData()
}

export function useWeeklyStore() {
  const [data, setDataState] = useState<AppData>(readLocalMirror)
  const [idbReady, setIdbReady] = useState(false)
  const dirtyRef = useRef(false)
  const dataRef = useRef(data)
  useEffect(() => { dataRef.current = data }, [data])

  const setData: Dispatch<SetStateAction<AppData>> = useCallback((action) => {
    dirtyRef.current = true
    setDataState(action)
  }, [])

  useEffect(() => {
    let active = true
    loadFromIdb()
      .then((saved) => {
        if (!active) return
        if (saved && !dirtyRef.current) {
          const normalized = normalizeAppData(saved)
          if (normalized) setDataState(normalized)
        }
        setIdbReady(true)
      })
      .catch(() => { if (active) setIdbReady(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      // localStorage quota may be full once history grows; IndexedDB is the primary store.
    }
    if (!idbReady) return
    const timer = window.setTimeout(() => {
      void saveToIdb(data).catch(() => {})
    }, 250)
    return () => window.clearTimeout(timer)
  }, [data, idbReady])

  useEffect(() => {
    if (!idbReady) return
    void maybeAutoSnapshot(dataRef.current).catch(() => {})
    const timer = window.setInterval(() => {
      void maybeAutoSnapshot(dataRef.current).catch(() => {})
    }, 5 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [idbReady])

  return { data, setData }
}
