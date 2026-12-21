export const BOSS_AVATAR_DATA_URI =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
      '<rect width="32" height="32" rx="8" fill="#201636"/>' +
      '<circle cx="16" cy="11" r="5" fill="#eee6ff"/>' +
      '<path d="M6 27a10 9 0 0 1 20 0Z" fill="#c3a2ff"/>' +
      '<path d="M12 18l4 5 4-5" fill="#201636"/>' +
    '</svg>'
  )

export const EDIZIONE = {
  tu: { nome: 'Boss', righe: [], dice: 'Boss', foto: () => BOSS_AVATAR_DATA_URI }
}
