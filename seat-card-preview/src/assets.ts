import type { Gpu } from "vgpu";
import { cubeView, type Texture } from "vgpu/core";

const ENVIRONMENT_URL = "/assets/studio-cubemap-prefiltered.png";
const CUBEMAP_COLUMNS = 3;
const CUBEMAP_ROWS = 2;

export interface StudioAssets {
  readonly environment: Texture;
  readonly environmentView: GPUTextureView;
  dispose(): void;
}

export async function loadStudioAssets(
  gpu: Gpu,
  signal?: AbortSignal,
): Promise<StudioAssets> {
  const response = await fetch(ENVIRONMENT_URL, { signal });
  if (!response.ok) {
    throw new Error(`Studio environment: HTTP ${response.status}`);
  }
  const blob = await response.blob();
  signal?.throwIfAborted();
  const bitmap = await createImageBitmap(blob);
  try {
    signal?.throwIfAborted();
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", {
      willReadFrequently: true,
    });
    if (!context) throw new Error("Could not decode the studio environment.");
    context.drawImage(bitmap, 0, 0);
    const atlas = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    signal?.throwIfAborted();
    return createAssets(gpu, {
      width: bitmap.width,
      height: bitmap.height,
      data: atlas,
    });
  } finally {
    bitmap.close();
  }
}

interface RgbaAtlas {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

function createAssets(gpu: Gpu, atlas: RgbaAtlas): StudioAssets {
  const faceSize = atlas.height / CUBEMAP_ROWS;
  const mipLevelCount = Math.floor(Math.log2(faceSize)) + 1;
  let expectedWidth = 0;
  for (let level = 0; level < mipLevelCount; level++) {
    expectedWidth += CUBEMAP_COLUMNS * Math.max(1, faceSize >> level);
  }
  if (
    !Number.isInteger(faceSize) ||
    2 ** (mipLevelCount - 1) !== faceSize ||
    atlas.width !== expectedWidth ||
    atlas.data.byteLength !== atlas.width * atlas.height * 4
  ) {
    throw new Error("Studio cubemap atlas is not a packed mip chain.");
  }
  const environment = gpu.device.createTexture({
    kind: "2d-array",
    size: [faceSize, faceSize],
    layers: 6,
    format: "rgba8unorm-srgb",
    usage: ["texture_binding", "copy_dst"],
    mipLevelCount,
    label: "seat-card-studio-cubemap",
  });
  try {
    uploadPackedCubemapMipAtlas(
      gpu,
      environment,
      atlas,
      faceSize,
      mipLevelCount,
    );
    const environmentView = cubeView(environment, {
      compat: true,
      label: "seat-card-studio-cubemap-view",
    });
    let disposed = false;
    return {
      environment,
      environmentView,
      dispose() {
        if (disposed) return;
        disposed = true;
        environment.destroy();
      },
    };
  } catch (error) {
    environment.destroy();
    throw error;
  }
}

function uploadPackedCubemapMipAtlas(
  gpu: Gpu,
  environment: Texture,
  atlas: RgbaAtlas,
  faceSize: number,
  mipLevelCount: number,
): void {
  let levelOffsetX = 0;
  for (let mipLevel = 0; mipLevel < mipLevelCount; mipLevel++) {
    const mipSize = Math.max(1, faceSize >> mipLevel);
    for (let face = 0; face < 6; face++) {
      const tileX = levelOffsetX + (face % CUBEMAP_COLUMNS) * mipSize;
      const tileY = Math.floor(face / CUBEMAP_COLUMNS) * mipSize;
      uploadCubemapMip(
        gpu,
        environment,
        atlas,
        tileX,
        tileY,
        face,
        mipLevel,
        mipSize,
      );
    }
    levelOffsetX += CUBEMAP_COLUMNS * mipSize;
  }
}

function uploadCubemapMip(
  gpu: Gpu,
  environment: Texture,
  atlas: RgbaAtlas,
  tileX: number,
  tileY: number,
  face: number,
  mipLevel: number,
  size: number,
): void {
  const sourceBytesPerRow = size * 4;
  const bytesPerRow = Math.ceil(sourceBytesPerRow / 256) * 256;
  const upload = new Uint8Array(bytesPerRow * size);
  for (let row = 0; row < size; row++) {
    const sourceStart = ((tileY + row) * atlas.width + tileX) * 4;
    upload.set(
      atlas.data.subarray(sourceStart, sourceStart + sourceBytesPerRow),
      row * bytesPerRow,
    );
  }
  gpu.gpu.queue.writeTexture(
    { texture: environment.gpu, mipLevel, origin: [0, 0, face] },
    upload,
    { bytesPerRow, rowsPerImage: size },
    [size, size, 1],
  );
}
