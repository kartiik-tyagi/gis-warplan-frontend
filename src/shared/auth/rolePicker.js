/** Legacy built-in roles that are no longer offered when assigning users. */
const HIDDEN_ROLE_CODES = new Set(['COMMANDER', 'PLANNER'])
const HIDDEN_ROLE_NAMES = new Set(['Commander', 'Planner'])

export function rolesForAssignmentPicker(roles) {
  if (!Array.isArray(roles)) return []
  return roles.filter((role) => {
    if (role?.code && HIDDEN_ROLE_CODES.has(role.code)) return false
  if (role?.name && HIDDEN_ROLE_NAMES.has(role.name)) return false
    return true
  })
}