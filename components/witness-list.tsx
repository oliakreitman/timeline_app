import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Users } from "lucide-react"
import {
  Witness,
  formatEmotionalImpact,
  formatRelatedEventTitles,
  formatStillWorksThere,
  formatWitnessContact,
  formatWitnessRelationship,
  normalizeWitnesses,
} from "@/lib/witnesses"

interface WitnessListProps {
  witnesses?: Array<Partial<Witness>> | null
  events?: Array<{ id: string; title: string }>
  emptyMessage?: string
}

export function WitnessList({
  witnesses,
  events = [],
  emptyMessage = "No witnesses listed.",
}: WitnessListProps) {
  const people = normalizeWitnesses(witnesses)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          Witnesses ({people.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {people.length === 0 ? (
          <p className="text-muted-foreground">{emptyMessage}</p>
        ) : (
          <div className="space-y-4">
            {people.map((witness) => (
              <div key={witness.id || witness.name} className="border rounded-lg p-4 space-y-1">
                <h4 className="font-semibold text-foreground">{witness.name || "Unnamed person"}</h4>
                <p className="text-sm text-muted-foreground">
                  How you know them: {formatWitnessRelationship(witness.relationship)}
                </p>
                <p className="text-sm text-muted-foreground">
                  Email: {formatWitnessContact(witness.email, witness.emailUnknown)}
                </p>
                <p className="text-sm text-muted-foreground">
                  Phone: {formatWitnessContact(witness.phone, witness.phoneUnknown)}
                </p>
                <p className="text-sm text-muted-foreground">
                  What they know: {witness.whatTheyKnow || "Not provided"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Events they know about: {formatRelatedEventTitles(witness.relatedEventIds, events)}
                </p>
                <p className="text-sm text-muted-foreground">
                  Still works there: {formatStillWorksThere(witness.stillWorksThere)}
                </p>
                <p className="text-sm text-muted-foreground">
                  Can describe emotional impact: {formatEmotionalImpact(witness.emotionalImpact)}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
