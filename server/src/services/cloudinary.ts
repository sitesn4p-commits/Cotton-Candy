import { randomUUID } from 'node:crypto'
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary'
import { env } from '../config.js'

if (env.cloudinaryUrl) cloudinary.config({ cloudinary_url: env.cloudinaryUrl })

export const uploadFolders = {
  offering: 'cotton-candy/offerings',
  gallery: 'cotton-candy/gallery',
  promotion: 'cotton-candy/promotions',
  home: 'cotton-candy/home',
  homeSlider: 'cotton-candy/home-slider',
  pageArtwork: 'cotton-candy/page-artwork',
} as const

export type UploadFolderKey = keyof typeof uploadFolders
export type UploadResourceType = 'image' | 'video'
export type DirectUploadAsset = { field: string; url: string; publicId: string; resourceType: UploadResourceType }

export function createClientUploadSignature(folderKey: unknown, resourceTypeValue: unknown) {
  const folder = typeof folderKey === 'string' && folderKey in uploadFolders
    ? uploadFolders[folderKey as UploadFolderKey]
    : null
  const resourceType = resourceTypeValue === 'image' || resourceTypeValue === 'video'
    ? resourceTypeValue
    : null
  if (!folder || !resourceType) throw Object.assign(new Error('Choose a valid upload folder and media type.'), { status: 400 })

  const config = cloudinary.config()
  if (!config.cloud_name || !config.api_key || !config.api_secret) {
    throw Object.assign(new Error('Cloudinary is not configured on the API yet.'), { status: 503 })
  }

  const timestamp = Math.floor(Date.now() / 1000)
  const publicId = randomUUID()
  const params = { folder, public_id: publicId, timestamp, overwrite: false }
  return {
    cloudName: config.cloud_name,
    apiKey: config.api_key,
    folder,
    publicId,
    resourceType,
    timestamp,
    overwrite: false,
    signature: cloudinary.utils.api_sign_request(params, config.api_secret),
  }
}

export function parseDirectUploadAssets(value: unknown, allowedFields: string[]): DirectUploadAsset[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw Object.assign(new Error('Uploaded media details are invalid.'), { status: 400 })

  const config = cloudinary.config()
  if (!config.cloud_name) throw Object.assign(new Error('Cloudinary is not configured on the API yet.'), { status: 503 })

  return value.map((entry) => {
    if (!entry || typeof entry !== 'object') throw Object.assign(new Error('Uploaded media details are invalid.'), { status: 400 })
    const asset = entry as Record<string, unknown>
    const field = typeof asset.field === 'string' ? asset.field : ''
    const url = typeof asset.url === 'string' ? asset.url : ''
    const publicId = typeof asset.publicId === 'string' ? asset.publicId : ''
    const resourceType = asset.resourceType === 'image' || asset.resourceType === 'video' ? asset.resourceType : null

    let parsedUrl: URL
    try { parsedUrl = new URL(url) } catch { throw Object.assign(new Error('Uploaded media URL is invalid.'), { status: 400 }) }
    if (!allowedFields.includes(field) || !resourceType || !publicId || publicId.length > 255 || parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'res.cloudinary.com' || parsedUrl.pathname.split('/')[1] !== config.cloud_name) {
      throw Object.assign(new Error('Uploaded media details are invalid.'), { status: 400 })
    }
    return { field, url, publicId, resourceType }
  })
}

export async function uploadAsset(file: Express.Multer.File, folder: string): Promise<UploadApiResponse> {
  if (!env.cloudinaryUrl) throw new Error('Cloudinary is not configured. Add CLOUDINARY_URL to server/.env.')
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder, resource_type: 'auto' }, (error, result) => {
      if (error || !result) return reject(error || new Error('Cloudinary did not return an upload result.'))
      return resolve(result)
    })
    stream.end(file.buffer)
  })
}

export async function removeAsset(publicId?: string) {
  if (!publicId || !env.cloudinaryUrl) return
  const imageResult = await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true })
  if (imageResult.result === 'not found') await cloudinary.uploader.destroy(publicId, { resource_type: 'video', invalidate: true })
}
