import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { readLocalDb, writeLocalDb, getTableRows, getLocalUploadsDir, type LocalDatabase } from './store'

const FK_TO_TABLE: Record<string, string> = {
  gie_id: 'gies',
  membre_id: 'membres',
  campagne_id: 'campagnes',
  intrant_id: 'intrants',
  compte_id: 'comptes',
  compte_destination_id: 'comptes',
  credit_id: 'credits',
  facture_id: 'factures',
  materiel_id: 'materiels',
  produit_id: 'materiel_produits',
  client_id: 'clients_externes',
  fournisseur_id: 'fournisseurs_externes',
  imputation_id: 'imputations',
  speculation_id: 'campagne_speculations',
  utilisateur_id: 'utilisateurs',
  user_id: 'utilisateurs',
  organisation_id: 'organisations',
  entreprise_id: 'entreprises',
  etablissement_id: 'etablissements',
  structure_id: 'structures_sante',
  hotel_id: 'hotels',
  eleve_id: 'eleves',
  classe_id: 'classes',
  enseignant_id: 'enseignants',
  matiere_id: 'matieres',
  niveau_id: 'niveaux',
  article_id: 'articles',
  categorie_id: 'categories',
  magasin_id: 'magasins',
  medicament_id: 'medicaments',
  patient_id: 'patients',
  chambre_id: 'chambres',
  reservation_id: 'reservations',
  bande_id: 'bandes',
  batiment_id: 'batiments',
  espece_id: 'especes_elevage',
  tiers_id: 'tiers',
  departement_id: 'departements',
}

const TABLE_TO_SINGULAR_FK: Record<string, string> = {
  gies: 'gie_id',
  membres: 'membre_id',
  campagnes: 'campagne_id',
  intrants: 'intrant_id',
  comptes: 'compte_id',
  credits: 'credit_id',
  factures: 'facture_id',
  materiels: 'materiel_id',
  materiel_produits: 'produit_id',
  clients_externes: 'client_id',
  fournisseurs_externes: 'fournisseur_id',
  imputations: 'imputation_id',
  campagne_speculations: 'speculation_id',
  utilisateurs: 'utilisateur_id',
}

function singularFkFor(tableName: string): string {
  if (TABLE_TO_SINGULAR_FK[tableName]) return TABLE_TO_SINGULAR_FK[tableName]
  const clean = tableName.endsWith('s') ? tableName.slice(0, -1) : tableName
  return `${clean}_id`
}

type SelectToken =
  | { kind: 'star' }
  | { kind: 'col'; alias: string; col: string }
  | { kind: 'rel'; alias: string; target: string; fkHint?: string; inner: boolean; subSelect: string }

function splitTopLevelCommas(str: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

function parseSelect(selectStr: string): SelectToken[] {
  const tokens: SelectToken[] = []
  for (const raw of splitTopLevelCommas(selectStr || '*')) {
    const part = raw.trim()
    if (!part) continue
    if (part === '*') {
      tokens.push({ kind: 'star' })
      continue
    }
    const parenIdx = part.indexOf('(')
    if (parenIdx !== -1 && part.endsWith(')')) {
      const head = part.slice(0, parenIdx).trim()
      const subSelect = part.slice(parenIdx + 1, -1).trim()
      const inner = head.includes('!inner')
      const headNoInner = head.replace(/!inner/g, '').replace(/!left/g, '')
      let alias = ''
      let target = headNoInner
      let fkHint: string | undefined

      if (headNoInner.includes(':')) {
        const [a, rest] = headNoInner.split(':', 2)
        alias = a.trim()
        target = rest.trim()
      }
      if (target.includes('!')) {
        const [t, fk] = target.split('!', 2)
        target = t.trim()
        fkHint = fk.trim()
      }
      if (!alias) alias = target
      tokens.push({ kind: 'rel', alias, target, fkHint, inner, subSelect })
      continue
    }
    if (part.includes(':')) {
      const [alias, col] = part.split(':', 2)
      tokens.push({ kind: 'col', alias: alias.trim(), col: col.trim() })
    } else {
      tokens.push({ kind: 'col', alias: part, col: part })
    }
  }
  return tokens
}

function projectRow(
  db: LocalDatabase,
  parentTable: string,
  row: Record<string, any>,
  tokens: SelectToken[]
): Record<string, any> | null {
  const hasStar = tokens.some((t) => t.kind === 'star')
  const out: Record<string, any> = hasStar ? { ...row } : {}

  for (const tok of tokens) {
    if (tok.kind === 'star') continue
    if (tok.kind === 'col') {
      out[tok.alias] = row[tok.col] !== undefined ? row[tok.col] : null
      continue
    }
    if (tok.kind === 'rel') {
      // Determine target table and FK column
      let targetTable = tok.target
      let fkCol: string | undefined = tok.fkHint

      if (FK_TO_TABLE[tok.target]) {
        fkCol = tok.target
        targetTable = FK_TO_TABLE[tok.target]
      } else if (!db.tables[targetTable] && FK_TO_TABLE[`${targetTable}_id`]) {
        fkCol = `${targetTable}_id`
        targetTable = FK_TO_TABLE[fkCol]
      }

      const subTokens = parseSelect(tok.subSelect)
      const targetRows = getTableRows(db, targetTable)

      // 1. Many-to-one: parent row has fkCol (or singularFkFor(targetTable))
      const candidateFk = fkCol || singularFkFor(targetTable)
      if (row[candidateFk] !== undefined) {
        const fkVal = row[candidateFk]
        if (fkVal === null || fkVal === undefined) {
          if (tok.inner) return null
          out[tok.alias] = null
        } else {
          const match = targetRows.find((r) => String(r.id) === String(fkVal))
          if (!match) {
            if (tok.inner) return null
            out[tok.alias] = null
          } else {
            out[tok.alias] = projectRow(db, targetTable, match, subTokens)
          }
        }
        continue
      }

      // 2. One-to-many: target table has parent's singular FK
      const reverseFk = singularFkFor(parentTable)
      const matches = targetRows
        .filter((r) => String(r[reverseFk] ?? '') === String(row.id ?? ''))
        .map((r) => projectRow(db, targetTable, r, subTokens))
        .filter(Boolean)
      if (tok.inner && matches.length === 0) return null
      out[tok.alias] = matches
    }
  }

  return out
}

function getNestedValue(row: Record<string, any>, col: string): any {
  if (!col.includes('.')) return row[col]
  const parts = col.split('.')
  let cur: any = row
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined
    cur = cur[p]
  }
  return cur
}

function matchPattern(val: any, pattern: string, caseInsensitive: boolean): boolean {
  if (val === null || val === undefined) return false
  const s = String(val)
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')
  const re = new RegExp(`^${escaped}$`, caseInsensitive ? 'i' : '')
  return re.test(s)
}

type FilterFn = (row: Record<string, any>) => boolean

function buildSingleCondition(col: string, op: string, rawVal: any): FilterFn {
  return (row) => {
    const val = getNestedValue(row, col)
    switch (op) {
      case 'eq':
        return val === rawVal || (val !== null && val !== undefined && String(val) === String(rawVal))
      case 'neq':
        return !(val === rawVal || (val !== null && val !== undefined && String(val) === String(rawVal)))
      case 'gt':
        return val !== null && val !== undefined && val > rawVal
      case 'gte':
        return val !== null && val !== undefined && val >= rawVal
      case 'lt':
        return val !== null && val !== undefined && val < rawVal
      case 'lte':
        return val !== null && val !== undefined && val <= rawVal
      case 'like':
        return matchPattern(val, String(rawVal), false)
      case 'ilike':
        return matchPattern(val, String(rawVal), true)
      case 'is':
        if (rawVal === null || rawVal === 'null') return val === null || val === undefined
        if (rawVal === true || rawVal === 'true') return val === true
        if (rawVal === false || rawVal === 'false') return val === false
        return val === rawVal
      case 'in': {
        const arr = Array.isArray(rawVal) ? rawVal : String(rawVal).replace(/^\(|\)$/g, '').split(',')
        return arr.some((x) => val === x || (val !== null && val !== undefined && String(val) === String(x)))
      }
      case 'contains': {
        if (Array.isArray(val) && Array.isArray(rawVal)) {
          return rawVal.every((x) => val.includes(x))
        }
        return JSON.stringify(val ?? '').includes(JSON.stringify(rawVal))
      }
      default:
        return true
    }
  }
}

function parseOrExpression(expr: string): FilterFn {
  const parts = splitTopLevelCommas(expr)
  const fns = parts.map((p) => {
    const firstDot = p.indexOf('.')
    const secondDot = firstDot !== -1 ? p.indexOf('.', firstDot + 1) : -1
    if (firstDot === -1 || secondDot === -1) return () => true
    const col = p.slice(0, firstDot).trim()
    const op = p.slice(firstDot + 1, secondDot).trim()
    const rawVal = p.slice(secondDot + 1).trim()
    return buildSingleCondition(col, op, rawVal)
  })
  return (row) => fns.some((fn) => fn(row))
}

export class LocalQueryBuilder {
  private table: string
  private action: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
  private selectCols = '*'
  private selectCount: 'exact' | 'planned' | 'estimated' | null = null
  private selectHead = false
  private payload: any = null
  private upsertConflict = 'id'
  private filters: FilterFn[] = []
  private orders: { col: string; ascending: boolean }[] = []
  private limitVal: number | null = null
  private rangeVal: [number, number] | null = null
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none'
  private returnAfterMutation = false

  constructor(table: string) {
    this.table = table
  }

  select(columns = '*', opts?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
    if (this.action !== 'select') {
      this.returnAfterMutation = true
    }
    this.selectCols = columns || '*'
    if (opts?.count) this.selectCount = opts.count
    if (opts?.head) this.selectHead = true
    return this
  }

  insert(values: any) {
    this.action = 'insert'
    this.payload = values
    return this
  }

  update(values: any) {
    this.action = 'update'
    this.payload = values
    return this
  }

  upsert(values: any, opts?: { onConflict?: string }) {
    this.action = 'upsert'
    this.payload = values
    if (opts?.onConflict) this.upsertConflict = opts.onConflict
    return this
  }

  delete() {
    this.action = 'delete'
    return this
  }

  eq(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'eq', val))
    return this
  }
  neq(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'neq', val))
    return this
  }
  gt(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'gt', val))
    return this
  }
  gte(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'gte', val))
    return this
  }
  lt(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'lt', val))
    return this
  }
  lte(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'lte', val))
    return this
  }
  like(col: string, val: string) {
    this.filters.push(buildSingleCondition(col, 'like', val))
    return this
  }
  ilike(col: string, val: string) {
    this.filters.push(buildSingleCondition(col, 'ilike', val))
    return this
  }
  is(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'is', val))
    return this
  }
  in(col: string, vals: any[]) {
    this.filters.push(buildSingleCondition(col, 'in', vals))
    return this
  }
  contains(col: string, val: any) {
    this.filters.push(buildSingleCondition(col, 'contains', val))
    return this
  }
  match(obj: Record<string, any>) {
    for (const [k, v] of Object.entries(obj)) {
      this.filters.push(buildSingleCondition(k, 'eq', v))
    }
    return this
  }
  filter(col: string, op: string, val: any) {
    this.filters.push(buildSingleCondition(col, op, val))
    return this
  }
  not(col: string, op: string, val: any) {
    const fn = buildSingleCondition(col, op, val)
    this.filters.push((r) => !fn(r))
    return this
  }
  or(expr: string) {
    this.filters.push(parseOrExpression(expr))
    return this
  }

  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean; referencedTable?: string }) {
    this.orders.push({ col, ascending: opts?.ascending !== false })
    return this
  }

  limit(n: number) {
    this.limitVal = n
    return this
  }

  range(from: number, to: number) {
    this.rangeVal = [from, to]
    return this
  }

  single() {
    this.singleMode = 'single'
    return this
  }

  maybeSingle() {
    this.singleMode = 'maybeSingle'
    return this
  }

  returns() {
    return this
  }

  overrideTypes() {
    return this
  }

  private execute(): { data: any; error: any; count?: number | null } {
    try {
      const db = readLocalDb()
      const rows = getTableRows(db, this.table)

      if (this.action === 'insert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload]
        const now = new Date().toISOString()
        const inserted: Record<string, any>[] = []
        for (const item of items) {
          const rec: Record<string, any> = {
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || now,
            ...item,
          }
          if (this.table !== 'etablissements' && rec.etablissement_id === undefined) {
            rec.etablissement_id = db.activeGieId
          }
          rows.push(rec)
          inserted.push(rec)
        }
        writeLocalDb(db)
        return this.formatResult(db, inserted, inserted.length)
      }

      if (this.action === 'upsert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload]
        const conflictCols = this.upsertConflict.split(',').map((s) => s.trim())
        const now = new Date().toISOString()
        const affected: Record<string, any>[] = []
        for (const item of items) {
          const idx = rows.findIndex((r) =>
            conflictCols.every((c) => item[c] !== undefined && String(r[c]) === String(item[c]))
          )
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item, updated_at: now }
            affected.push(rows[idx])
          } else {
            const rec: Record<string, any> = {
              id: item.id || crypto.randomUUID(),
              created_at: item.created_at || now,
              ...item,
            }
            if (this.table !== 'etablissements' && rec.etablissement_id === undefined) {
              rec.etablissement_id = db.activeGieId
            }
            rows.push(rec)
            affected.push(rec)
          }
        }
        writeLocalDb(db)
        return this.formatResult(db, affected, affected.length)
      }

      if (this.action === 'update') {
        const now = new Date().toISOString()
        const updated: Record<string, any>[] = []
        for (let i = 0; i < rows.length; i++) {
          if (this.filters.every((f) => f(rows[i]))) {
            rows[i] = { ...rows[i], ...this.payload, updated_at: now }
            updated.push(rows[i])
          }
        }
        writeLocalDb(db)
        return this.formatResult(db, updated, updated.length)
      }

      if (this.action === 'delete') {
        const kept: Record<string, any>[] = []
        const removed: Record<string, any>[] = []
        for (const r of rows) {
          if (this.filters.every((f) => f(r))) removed.push(r)
          else kept.push(r)
        }
        db.tables[this.table] = kept
        writeLocalDb(db)
        return this.formatResult(db, removed, removed.length)
      }

      // SELECT
      const tokens = parseSelect(this.selectCols)
      let matched = rows.filter((r) => this.filters.every((f) => f(r)))

      if (this.orders.length > 0) {
        matched = [...matched].sort((a, b) => {
          for (const ord of this.orders) {
            const av = getNestedValue(a, ord.col)
            const bv = getNestedValue(b, ord.col)
            if (av === bv) continue
            if (av === null || av === undefined) return ord.ascending ? 1 : -1
            if (bv === null || bv === undefined) return ord.ascending ? -1 : 1
            const cmp = typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av).localeCompare(String(bv))
            if (cmp !== 0) return ord.ascending ? cmp : -cmp
          }
          return 0
        })
      }

      const projected = matched
        .map((r) => projectRow(db, this.table, r, tokens))
        .filter((r): r is Record<string, any> => r !== null)

      const totalCount = projected.length

      let sliced = projected
      if (this.rangeVal) {
        sliced = sliced.slice(this.rangeVal[0], this.rangeVal[1] + 1)
      }
      if (this.limitVal !== null) {
        sliced = sliced.slice(0, this.limitVal)
      }

      if (this.selectHead) {
        return { data: null, error: null, count: this.selectCount ? totalCount : null }
      }

      return this.formatResult(db, sliced, totalCount, true)
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : 'Local DB error' }, count: null }
    }
  }

  private formatResult(db: LocalDatabase, rows: Record<string, any>[], totalCount: number, alreadyProjected = false) {
    let outRows = rows
    if (!alreadyProjected && this.returnAfterMutation) {
      const tokens = parseSelect(this.selectCols)
      outRows = rows.map((r) => projectRow(db, this.table, r, tokens)).filter(Boolean) as Record<string, any>[]
    }

    if (this.singleMode === 'single') {
      if (outRows.length === 0) {
        return { data: null, error: { code: 'PGRST116', message: 'No rows found' }, count: this.selectCount ? totalCount : null }
      }
      return { data: outRows[0], error: null, count: this.selectCount ? totalCount : null }
    }
    if (this.singleMode === 'maybeSingle') {
      return { data: outRows[0] ?? null, error: null, count: this.selectCount ? totalCount : null }
    }
    return { data: outRows, error: null, count: this.selectCount ? totalCount : null }
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: any; count?: number | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected)
  }
}

export function createLocalSupabaseServerClient() {
  return {
    from(table: string) {
      return new LocalQueryBuilder(table)
    },
    async rpc(fnName: string, params?: Record<string, any>) {
      if (fnName === 'mon_acces') {
        return { data: 'complet', error: null }
      }
      const db = readLocalDb()
      const gies = getTableRows(db, 'etablissements')
      const gie = gies.find((g) => g.id === db.activeGieId) || gies[0]
      if (!gie) return { data: null, error: { message: 'GIE introuvable' } }

      if (fnName === 'update_gie_infos' && params) {
        if (params.p_nom !== undefined) gie.nom = params.p_nom
        if (params.p_adresse !== undefined) gie.adresse = params.p_adresse
        if (params.p_telephone !== undefined) gie.telephone = params.p_telephone
        if (params.p_email !== undefined) gie.email = params.p_email
        if (params.p_devise !== undefined) gie.devise = params.p_devise
        if (params.p_pays !== undefined) gie.pays = params.p_pays
        if (params.p_ninea !== undefined) gie.ninea = params.p_ninea
        if (params.p_rccm !== undefined) gie.rccm = params.p_rccm
        writeLocalDb(db)
        return { data: true, error: null }
      }
      if (fnName === 'update_gie_logo' && params) {
        gie.logo_url = params.p_logo_url ?? null
        writeLocalDb(db)
        return { data: true, error: null }
      }
      return { data: null, error: null }
    },
    storage: {
      from(bucket: string) {
        return {
          async upload(filePath: string, fileBody: any) {
            try {
              const dir = path.join(getLocalUploadsDir(), bucket)
              const target = path.join(dir, filePath)
              fs.mkdirSync(path.dirname(target), { recursive: true })
              let buf: Buffer
              if (Buffer.isBuffer(fileBody)) buf = fileBody
              else if (fileBody && typeof fileBody.arrayBuffer === 'function') {
                buf = Buffer.from(await fileBody.arrayBuffer())
              } else {
                buf = Buffer.from(String(fileBody || ''))
              }
              fs.writeFileSync(target, buf)
              return { data: { path: filePath }, error: null }
            } catch (err) {
              return { data: null, error: { message: err instanceof Error ? err.message : 'Upload error' } }
            }
          },
          async remove(paths: string[]) {
            for (const p of paths || []) {
              const target = path.join(getLocalUploadsDir(), bucket, p)
              try {
                if (fs.existsSync(target)) fs.unlinkSync(target)
              } catch { }
            }
            return { data: paths, error: null }
          },
          getPublicUrl(filePath: string) {
            return { data: { publicUrl: `/api/local-uploads/${bucket}/${filePath}` } }
          },
        }
      },
    },
    auth: {
      async getUser() {
        const db = readLocalDb()
        const users = getTableRows(db, 'utilisateurs')
        const u = users.find((x) => x.id === db.activeUserId) || users[0]
        return {
          data: {
            user: u
              ? {
                id: u.id,
                email: u.email || 'local@d-scholar.app',
                user_metadata: {
                  nom_complet: u.nom_complet || u.identifiant || 'Administrateur Local',
                  gie_id: u.etablissement_id || db.activeGieId,
                },
              }
              : null,
          },
          error: null,
        }
      },
      async getSession() {
        const { data } = await this.getUser()
        return { data: { session: data.user ? { user: data.user, access_token: 'local-mode' } : null }, error: null }
      },
      async getClaims() {
        const { data } = await this.getUser()
        return { data: data.user ? { claims: { sub: data.user.id, email: data.user.email } } : null, error: null }
      },
      async signInWithPassword() {
        const { data } = await this.getUser()
        return { data: { user: data.user, session: data.user ? { user: data.user } : null }, error: null }
      },
      async signOut() {
        return { error: null }
      },
      async updateUser() {
        const { data } = await this.getUser()
        return { data: { user: data.user }, error: null }
      },
      admin: {
        async listUsers() {
          const db = readLocalDb()
          const users = getTableRows(db, 'utilisateurs').map((u) => ({
            id: u.id,
            email: u.email || `${u.identifiant || 'user'}@d-scholar.local`,
            user_metadata: { nom_complet: u.nom_complet || u.identifiant || '' },
          }))
          return { data: { users }, error: null }
        },
        async getUserById(id: string) {
          const db = readLocalDb()
          const u = getTableRows(db, 'utilisateurs').find((x) => x.id === id)
          return { data: { user: u ? { id: u.id, email: u.email || '' } : null }, error: null }
        },
        async createUser(opts: any) {
          const id = crypto.randomUUID()
          return { data: { user: { id, email: opts?.email || '' } }, error: null }
        },
        async updateUserById(id: string, opts: any) {
          const db = readLocalDb()
          const u = getTableRows(db, 'utilisateurs').find((x) => x.id === id)
          if (u && opts?.email) {
            u.email = opts.email
            writeLocalDb(db)
          }
          return { data: { user: { id, email: opts?.email || u?.email || '' } }, error: null }
        },
        async deleteUser() {
          return { data: {}, error: null }
        },
      },
    },
  } as any
}


