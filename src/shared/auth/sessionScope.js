/** True when the signed-in user is the global Administrator. */
export function isAdministrator(session) {
  return Boolean(session?.me?.roleCodes?.includes('ADMINISTRATOR'))
}

/**
 * The country side this account is bound to: Side Apex administers one side;
 * marked seats (COSC / Theatre Commander / …) use their home side.
 */
export function primarySideId(session) {
  const me = session?.me
  if (!me) return null
  if (me.administeredSideId != null && me.administeredSideId !== '') {
    return String(me.administeredSideId)
  }
  if (me.homeSideId != null && me.homeSideId !== '') {
    return String(me.homeSideId)
  }
  return null
}

/**
 * Non-admin users who only work with one implied side. Hide Side pickers and
 * lock filters to {@link primarySideId} for space and clearer UX.
 */
export function isSideBound(session) {
  return !isAdministrator(session) && primarySideId(session) != null
}
