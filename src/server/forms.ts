export class FormError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

async function readBody(request: Request, limit: number) {
  if (Number(request.headers.get('Content-Length')) > limit) {
    throw new FormError('提交内容超出大小限制。', 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new FormError('请提交表单。');

  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        throw new FormError('提交内容超出大小限制。');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  } finally {
    reader.releaseLock();
  }
}

export async function readForm(request: Request, limit: number) {
  try {
    return await new Response(await readBody(request, limit), {
      headers: { 'Content-Type': request.headers.get('Content-Type') ?? '' },
    }).formData();
  } catch (error) {
    if (error instanceof FormError) throw error;
    throw new FormError('表单读取失败，请重新提交。');
  }
}

export async function readJson(request: Request, limit: number): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse((await readBody(request, limit)).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof FormError) throw error;
  }
  throw new FormError('提交内容无法读取，请重试。');
}

export function textField(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}
