import type { FastifyRequest } from 'fastify';
import { AppError } from '../errors.ts';

/** The file of a `multipart/form-data` request. Its name and type say nothing: `ctx.media.store` looks at what it is. */
export async function uploadedFile(req: FastifyRequest): Promise<Buffer> {
  const file = await req.file();
  const bytes = await file?.toBuffer().catch((error: { code?: string }) => {
    if (error.code !== 'FST_REQ_FILE_TOO_LARGE') throw error;
    throw new AppError('invalid_request', { text: { key: 'common.fileTooLarge' } });
  });
  if (!bytes) throw new AppError('invalid_request');
  return bytes;
}
