/**
 * 洛阳理工学院乘方教务登录密码加密
 * 算法：AES-128-ECB + PKCS7 填充
 * 密钥：4 位验证码重复 4 次（verifycode.repeat(4)，16 字节 UTF-8）
 * 输出：小写十六进制（hex）密文
 */
import CryptoJS from 'crypto-js'

export function encryptLitPassword(password: string, verifyCode: string): string {
  const code = String(verifyCode || '').trim()
  if (code.length !== 4) {
    throw new Error('验证码必须为 4 位字符')
  }
  const key = CryptoJS.enc.Utf8.parse(code.repeat(4))
  const plaintext = CryptoJS.enc.Utf8.parse(password)
  const encrypted = CryptoJS.AES.encrypt(plaintext, key, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.Pkcs7
  })
  return encrypted.ciphertext.toString(CryptoJS.enc.Hex).toLowerCase()
}
