export interface Witness {
  id: string
  name: string
  relationship: string
  email: string
  emailUnknown: boolean
  phone: string
  phoneUnknown: boolean
  whatTheyKnow: string
  relatedEventIds: string[]
  stillWorksThere: string
  emotionalImpact: string
}

type RelatedEvent = {
  id: string
  title: string
}

export const WITNESS_RELATIONSHIPS = [
  { value: "coworker", label: "Coworker" },
  { value: "supervisor", label: "Supervisor or manager" },
  { value: "hr", label: "HR" },
  { value: "family", label: "Family" },
  { value: "friend", label: "Friend" },
  { value: "doctor", label: "Doctor or counselor" },
  { value: "other", label: "Other" },
] as const

export const STILL_WORKS_THERE_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "not-sure", label: "Not sure" },
  { value: "never", label: "Never worked there" },
] as const

export const EMOTIONAL_IMPACT_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "not-sure", label: "Not sure" },
] as const

export const emptyWitness = (): Omit<Witness, "id"> => ({
  name: "",
  relationship: "",
  email: "",
  emailUnknown: false,
  phone: "",
  phoneUnknown: false,
  whatTheyKnow: "",
  relatedEventIds: [],
  stillWorksThere: "",
  emotionalImpact: "",
})

export const normalizeWitness = (witness: Partial<Witness> | null | undefined): Witness => ({
  id: witness?.id || "",
  name: witness?.name || "",
  relationship: witness?.relationship || "",
  email: witness?.email || "",
  emailUnknown: Boolean(witness?.emailUnknown),
  phone: witness?.phone || "",
  phoneUnknown: Boolean(witness?.phoneUnknown),
  whatTheyKnow: witness?.whatTheyKnow || "",
  relatedEventIds: Array.isArray(witness?.relatedEventIds) ? witness.relatedEventIds : [],
  stillWorksThere: witness?.stillWorksThere || "",
  emotionalImpact: witness?.emotionalImpact || "",
})

export const normalizeWitnesses = (witnesses?: Array<Partial<Witness>> | null): Witness[] =>
  (witnesses || []).map((witness) => normalizeWitness(witness)).filter((witness) => Boolean(witness.id || witness.name))

const labelFor = (
  options: ReadonlyArray<{ value: string; label: string }>,
  value?: string
) => options.find((option) => option.value === value)?.label || value || "Not provided"

export const formatWitnessRelationship = (value?: string) => labelFor(WITNESS_RELATIONSHIPS, value)

export const formatStillWorksThere = (value?: string) => labelFor(STILL_WORKS_THERE_OPTIONS, value)

export const formatEmotionalImpact = (value?: string) => labelFor(EMOTIONAL_IMPACT_OPTIONS, value)

export const formatWitnessContact = (value: string | undefined, unknown: boolean | undefined) => {
  if (unknown) return "I don't have it"
  if (value && value.trim()) return value
  return "Not provided"
}

export const formatRelatedEventTitles = (
  relatedEventIds: string[] | undefined,
  events: RelatedEvent[]
) => {
  const titles = (relatedEventIds || [])
    .map((eventId) => events.find((event) => event.id === eventId)?.title)
    .filter((title): title is string => Boolean(title))

  return titles.length > 0 ? titles.join(", ") : "None selected"
}

export const pruneWitnessEventIds = (witnesses: Witness[], eventIds: string[]): Witness[] => {
  const validIds = new Set(eventIds)
  let changed = false

  const nextWitnesses = witnesses.map((witness) => {
    const relatedEventIds = (witness.relatedEventIds || []).filter((eventId) => validIds.has(eventId))
    if (relatedEventIds.length !== (witness.relatedEventIds || []).length) {
      changed = true
      return { ...witness, relatedEventIds }
    }
    return witness
  })

  return changed ? nextWitnesses : witnesses
}
