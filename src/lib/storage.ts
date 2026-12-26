import type { AppData } from '../types'

const DB_NAME = 'huanloop-db'
const DB_VERSION = 1
const APP_DATA_KEY = 'appData'
const LAST_SNAPSHOT_KEY = 'huanloop-last-snapshot-at'
const MAX_SNAPSHOTS = 15
export const AUTO_SNAPSHOT_INTERVAL_MS = 60 * 60 * 1000

export type DataSnapshot = {
  id: string
  createdAt: string
  label: string
  data: AppData
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持 IndexedDB'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'))
  })
  return dbPromise
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'))
  })
}

export async function loadFromIdb(): Promise<AppData | null> {
  const db = await openDb()
  const value = await requestToPromise(db.transaction('kv', 'readonly').objectStore('kv').get(APP_DATA_KEY))
  return value && typeof value === 'object' ? (value as AppData) : null
}

export async function saveToIdb(data: AppData): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite')
    tx.objectStore('kv').put(data, APP_DATA_KEY)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 写入失败'))
  })
}

export async function saveSnapshot(data: AppData, label: string): Promise<DataSnapshot> {
  const db = await openDb()
  const createdAt = new Date().toISOString()
  const snapshot: DataSnapshot = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt,
    label,
    data: structuredClone(data),
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readwrite')
    tx.objectStore('snapshots').put(snapshot)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('快照写入失败'))
  })
  localStorage.setItem(LAST_SNAPSHOT_KEY, createdAt)
  await pruneSnapshots()
  return snapshot
}

async function pruneSnapshots(): Promise<void> {
  const all = await listSnapshots()
  const extras = all.slice(MAX_SNAPSHOTS)
  if (!extras.length) return
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readwrite')
    extras.forEach((item) => tx.objectStore('snapshots').delete(item.id))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('快照清理失败'))
  })
}

export async function listSnapshots(): Promise<DataSnapshot[]> {
  const db = await openDb()
  const all = await requestToPromise(db.transaction('snapshots', 'readonly').objectStore('snapshots').getAll()) as DataSnapshot[]
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function maybeAutoSnapshot(data: AppData): Promise<boolean> {
  const last = Number(localStorage.getItem(LAST_SNAPSHOT_KEY) ?? 0)
  if (Number.isFinite(last) && Date.now() - last < AUTO_SNAPSHOT_INTERVAL_MS) return false
  await saveSnapshot(data, '自动快照')
  return true
}

export function readLastSnapshotAt(): string {
  const ts = Number(localStorage.getItem(LAST_SNAPSHOT_KEY) ?? 0)
  return ts ? new Date(ts).toISOString() : ''
}
