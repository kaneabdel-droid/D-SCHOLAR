import { NextResponse, type NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'
import { getLocalUploadsDir } from '@/lib/local-engine/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (process.env.DEMBA_LOCAL_MODE !== '1') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const { path: segs } = await context.params
  const baseDir = getLocalUploadsDir()
  const fullPath = path.resolve(baseDir, ...(segs || []))
  if (!fullPath.startsWith(path.resolve(baseDir)) || !fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 })
  }
  const buf = fs.readFileSync(fullPath)
  const ext = path.extname(fullPath).toLowerCase()
  const contentType =
    ext === '.png' ? 'image/png'
      : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
      : ext === '.webp' ? 'image/webp'
      : ext === '.pdf' ? 'application/pdf'
      : 'application/octet-stream'
  return new NextResponse(buf, { headers: { 'Content-Type': contentType } })
}

