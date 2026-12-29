"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { TimelineEvent, Witness } from "@/app/page"
import { Edit, Plus, Trash2 } from "lucide-react"
import {
  EMOTIONAL_IMPACT_OPTIONS,
  STILL_WORKS_THERE_OPTIONS,
  WITNESS_RELATIONSHIPS,
  emptyWitness,
  formatEmotionalImpact,
  formatRelatedEventTitles,
  formatStillWorksThere,
  formatWitnessContact,
  formatWitnessRelationship,
  pruneWitnessEventIds,
} from "@/lib/witnesses"

interface WitnessBuilderProps {
  events: TimelineEvent[]
  witnesses: Witness[]
  setWitnesses: (witnesses: Witness[]) => void
  noWitnesses: boolean
  setNoWitnesses: (value: boolean) => void
  onFormOpenChange?: (isOpen: boolean) => void
}

const formatPhoneNumber = (value: string) => {
  const phoneNumber = value.replace(/\D/g, "")
  if (phoneNumber.length <= 3) {
    return phoneNumber
  }
  if (phoneNumber.length <= 6) {
    return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3)}`
  }
  return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3, 6)}-${phoneNumber.slice(6, 10)}`
}

export function WitnessBuilder({
  events,
  witnesses,
  setWitnesses,
  noWitnesses,
  setNoWitnesses,
  onFormOpenChange,
}: WitnessBuilderProps) {
  const [isAdding, setIsAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [currentWitness, setCurrentWitness] = useState(emptyWitness())
  const [askAnyoneElse, setAskAnyoneElse] = useState(false)
  const [nameError, setNameError] = useState("")

  useEffect(() => {
    onFormOpenChange?.(isAdding)
  }, [isAdding, onFormOpenChange])

  useEffect(() => {
    const pruned = pruneWitnessEventIds(witnesses, events.map((event) => event.id))
    if (pruned !== witnesses) {
      setWitnesses(pruned)
    }
  }, [events, witnesses, setWitnesses])

  const resetForm = () => {
    setIsAdding(false)
    setEditingId(null)
    setCurrentWitness(emptyWitness())
    setNameError("")
  }

  const startAdd = () => {
    setNoWitnesses(false)
    setAskAnyoneElse(false)
    setEditingId(null)
    setCurrentWitness(emptyWitness())
    setNameError("")
    setIsAdding(true)
  }

  const startEdit = (witness: Witness) => {
    setAskAnyoneElse(false)
    setEditingId(witness.id)
    setCurrentWitness({
      name: witness.name || "",
      relationship: witness.relationship || "",
      email: witness.email || "",
      emailUnknown: Boolean(witness.emailUnknown),
      phone: witness.phone || "",
      phoneUnknown: Boolean(witness.phoneUnknown),
      whatTheyKnow: witness.whatTheyKnow || "",
      relatedEventIds: witness.relatedEventIds || [],
      stillWorksThere: witness.stillWorksThere || "",
      emotionalImpact: witness.emotionalImpact || "",
    })
    setNameError("")
    setIsAdding(true)
  }

  const handleSave = () => {
    if (!currentWitness.name.trim()) {
      setNameError("Full name is required")
      return
    }

    const savedWitness: Witness = {
      id: editingId || `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      name: currentWitness.name.trim(),
      relationship: currentWitness.relationship,
      email: currentWitness.emailUnknown ? "" : currentWitness.email.trim(),
      emailUnknown: currentWitness.emailUnknown,
      phone: currentWitness.phoneUnknown ? "" : currentWitness.phone.trim(),
      phoneUnknown: currentWitness.phoneUnknown,
      whatTheyKnow: currentWitness.whatTheyKnow.trim(),
      relatedEventIds: currentWitness.relatedEventIds,
      stillWorksThere: currentWitness.stillWorksThere,
      emotionalImpact: currentWitness.emotionalImpact,
    }

    if (editingId) {
      setWitnesses(witnesses.map((witness) => (witness.id === editingId ? savedWitness : witness)))
      resetForm()
      return
    }

    setWitnesses([...witnesses, savedWitness])
    setNoWitnesses(false)
    resetForm()
    setAskAnyoneElse(true)
  }

  const handleDelete = (id: string) => {
    const nextWitnesses = witnesses.filter((witness) => witness.id !== id)
    setWitnesses(nextWitnesses)
    if (nextWitnesses.length === 0) {
      setAskAnyoneElse(false)
    }
  }

  const toggleRelatedEvent = (eventId: string) => {
    const relatedEventIds = currentWitness.relatedEventIds.includes(eventId)
      ? currentWitness.relatedEventIds.filter((id) => id !== eventId)
      : [...currentWitness.relatedEventIds, eventId]
    setCurrentWitness({ ...currentWitness, relatedEventIds })
  }

  return (
    <div className="space-y-6">
      <p className="text-muted-foreground">
        Who saw or heard what happened, or knows how it affected you? List anyone you can think of, even if you are not sure they would help. Please do not contact them about this for us.
      </p>

      {witnesses.length > 0 && (
        <div className="space-y-4">
          {witnesses.map((witness) => (
            <Card key={witness.id}>
              <CardContent className="pt-6">
                <div className="flex justify-between items-start gap-4">
                  <div className="space-y-1">
                    <h4 className="font-semibold text-foreground">{witness.name}</h4>
                    <p className="text-sm text-muted-foreground">
                      {formatWitnessRelationship(witness.relationship)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Email: {formatWitnessContact(witness.email, witness.emailUnknown)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Phone: {formatWitnessContact(witness.phone, witness.phoneUnknown)}
                    </p>
                    {witness.whatTheyKnow && (
                      <p className="text-sm text-muted-foreground">{witness.whatTheyKnow}</p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      Events: {formatRelatedEventTitles(witness.relatedEventIds, events)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Still works there: {formatStillWorksThere(witness.stillWorksThere)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Can describe emotional impact: {formatEmotionalImpact(witness.emotionalImpact)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => startEdit(witness)} disabled={isAdding}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDelete(witness.id)} disabled={isAdding}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {isAdding && (
        <Card>
          <CardHeader>
            <CardTitle>{editingId ? "Edit Person" : "Add a Person"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="witnessName">Full name *</Label>
              <Input
                id="witnessName"
                value={currentWitness.name}
                onChange={(e) => {
                  setCurrentWitness({ ...currentWitness, name: e.target.value })
                  if (e.target.value.trim()) setNameError("")
                }}
                placeholder="Enter their full name"
                aria-invalid={Boolean(nameError)}
              />
              {nameError && <p className="text-sm text-red-600 dark:text-red-400">{nameError}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="witnessRelationship">How do you know them?</Label>
              <Select
                id="witnessRelationship"
                value={currentWitness.relationship}
                onChange={(e) => setCurrentWitness({ ...currentWitness, relationship: e.target.value })}
              >
                <option value="">Select one</option>
                {WITNESS_RELATIONSHIPS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="witnessEmail">Email</Label>
              <Input
                id="witnessEmail"
                type="email"
                value={currentWitness.email}
                onChange={(e) => setCurrentWitness({ ...currentWitness, email: e.target.value, emailUnknown: false })}
                placeholder="Enter their email"
                disabled={currentWitness.emailUnknown}
              />
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  id="witnessEmailUnknown"
                  type="checkbox"
                  checked={currentWitness.emailUnknown}
                  onChange={(e) =>
                    setCurrentWitness({
                      ...currentWitness,
                      emailUnknown: e.target.checked,
                      email: e.target.checked ? "" : currentWitness.email,
                    })
                  }
                  className="w-4 h-4 text-primary accent-primary"
                />
                <span className="text-sm text-foreground">I don't have it</span>
              </label>
            </div>

            <div className="space-y-2">
              <Label htmlFor="witnessPhone">Phone</Label>
              <Input
                id="witnessPhone"
                value={currentWitness.phone}
                onChange={(e) =>
                  setCurrentWitness({
                    ...currentWitness,
                    phone: formatPhoneNumber(e.target.value),
                    phoneUnknown: false,
                  })
                }
                placeholder="(555) 123-4567"
                disabled={currentWitness.phoneUnknown}
              />
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  id="witnessPhoneUnknown"
                  type="checkbox"
                  checked={currentWitness.phoneUnknown}
                  onChange={(e) =>
                    setCurrentWitness({
                      ...currentWitness,
                      phoneUnknown: e.target.checked,
                      phone: e.target.checked ? "" : currentWitness.phone,
                    })
                  }
                  className="w-4 h-4 text-primary accent-primary"
                />
                <span className="text-sm text-foreground">I don't have it</span>
              </label>
            </div>

            <div className="space-y-2">
              <Label htmlFor="witnessWhatTheyKnow">What did they see, hear, or know?</Label>
              <Textarea
                id="witnessWhatTheyKnow"
                value={currentWitness.whatTheyKnow}
                onChange={(e) => setCurrentWitness({ ...currentWitness, whatTheyKnow: e.target.value })}
                placeholder="Describe what this person knows"
                className="min-h-[100px]"
              />
            </div>

            <div className="space-y-2">
              <Label>Which events do they know about?</Label>
              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground">No events have been added yet.</p>
              ) : (
                <div className="space-y-2">
                  {events.map((event) => (
                    <label key={event.id} className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentWitness.relatedEventIds.includes(event.id)}
                        onChange={() => toggleRelatedEvent(event.id)}
                        className="mt-1 w-4 h-4 text-primary accent-primary"
                      />
                      <span className="text-sm text-foreground">{event.title}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Do they still work there?</Label>
              <div className="flex flex-wrap gap-4">
                {STILL_WORKS_THERE_OPTIONS.map((option) => (
                  <label key={option.value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="stillWorksThere"
                      value={option.value}
                      checked={currentWitness.stillWorksThere === option.value}
                      onChange={() => setCurrentWitness({ ...currentWitness, stillWorksThere: option.value })}
                      className="w-4 h-4 text-primary accent-primary"
                    />
                    <span className="text-sm text-foreground">{option.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Can they describe how this affected you emotionally?</Label>
              <div className="flex flex-wrap gap-4">
                {EMOTIONAL_IMPACT_OPTIONS.map((option) => (
                  <label key={option.value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="emotionalImpact"
                      value={option.value}
                      checked={currentWitness.emotionalImpact === option.value}
                      onChange={() => setCurrentWitness({ ...currentWitness, emotionalImpact: option.value })}
                      className="w-4 h-4 text-primary accent-primary"
                    />
                    <span className="text-sm text-foreground">{option.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleSave}>{editingId ? "Update Person" : "Save Person"}</Button>
              <Button variant="outline" onClick={resetForm}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!isAdding && askAnyoneElse && witnesses.length > 0 && (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <p className="font-medium text-foreground">Is there anyone else?</p>
            <div className="flex gap-2">
              <Button onClick={startAdd}>Yes</Button>
              <Button variant="outline" onClick={() => setAskAnyoneElse(false)}>
                No
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!isAdding && !askAnyoneElse && (
        <div className="flex flex-col sm:flex-row gap-2">
          <Button onClick={startAdd} className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            {witnesses.length > 0 ? "Add another person" : "Add a person"}
          </Button>
          {witnesses.length === 0 && (
            <Button
              variant={noWitnesses ? "default" : "outline"}
              onClick={() => {
                setNoWitnesses(true)
                setAskAnyoneElse(false)
              }}
            >
              I can't think of any witnesses
            </Button>
          )}
        </div>
      )}

      {noWitnesses && witnesses.length === 0 && !isAdding && (
        <p className="text-sm text-muted-foreground">
          You selected that you can't think of any witnesses. You can still add someone if you remember a person later.
        </p>
      )}
    </div>
  )
}
