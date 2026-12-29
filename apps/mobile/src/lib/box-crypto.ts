import { BoxError, type BoxCrypto, type Bytes } from "@lingos/core";
import { aesDecryptAsync, aesEncryptAsync, AESEncryptionKey, AESSealedData, CryptoDigestAlgorithm, digest, getRandomValues } from "expo-crypto";

/** The phone's own encryption, for sync. `checkVectors` must pass in a real build after each change here or in expo-crypto. */
export function phoneCrypto(): BoxCrypto {
  // A part of a larger buffer is copied, so that the native side can never see the rest of it.
  const own = (b: Bytes) => (b.byteLength === b.buffer.byteLength ? b : b.slice());
  return {
    random: (count) => {
      try {
        return getRandomValues(new Uint8Array(count));
      } catch {
        throw new BoxError("no_crypto");
      }
    },
    sha256: async (data) => new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, own(data))),
    encrypt: async (key, iv, plain, about) => {
      const sealed = await aesEncryptAsync(own(plain), await AESEncryptionKey.import(own(key)), { nonce: { bytes: own(iv) }, tagLength: 16, additionalData: own(about) });
      return new Uint8Array(await sealed.ciphertext({ includeTag: true }));
    },
    decrypt: async (key, iv, sealed, about) =>
      new Uint8Array(await aesDecryptAsync(AESSealedData.fromParts(own(iv), own(sealed), 16), await AESEncryptionKey.import(own(key)), { additionalData: own(about) })),
  };
}
