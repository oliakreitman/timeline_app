import React, { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { TimelineEvent, Complaint } from "@/app/page"
import { Plus, Trash2, Edit } from "lucide-react"
import { sortTimelineEvents } from "@/lib/utils"
import { InProgressEventDraft, uploadFile } from "@/lib/database"

interface EventBuilderProps {
  events: TimelineEvent[]
  setEvents: (events: TimelineEvent[]) => void
  complaints: Complaint[]
  setComplaints: React.Dispatch<React.SetStateAction<Complaint[]>>
  userId: string
  initialDraft?: InProgressEventDraft | null
  onDraftChange?: (draft: InProgressEventDraft | null) => void
}

const emptyCurrentEvent = (): Partial<TimelineEvent> => ({
  type: "",
  title: "",
  description: "",
  approximateDate: "",
  details: {},
  attachments: [],
  didComplain: false,
  complaintTo: "",
  complaintDate: ""
})

const emptyNewComplaint = (): Partial<Complaint> => ({
  title: "",
  description: "",
  approximateDate: "",
  complaintTo: "",
  complaintDate: ""
})

type PendingUpload = {
  attachmentId: string
  file: File
}

type EventAttachment = NonNullable<TimelineEvent["attachments"]>[number]

const savedAttachments = (attachments?: TimelineEvent["attachments"]) =>
  (attachments || []).filter((attachment) => Boolean(attachment.url))

const buildUploadError = (failedNames: string[], missingNames: string[]) => {
  const parts: string[] = []

  if (failedNames.length > 0) {
    parts.push(
      `Could not upload ${failedNames.join(", ")}. Check your internet connection, then retry.`
    )
  }

  if (missingNames.length > 0) {
    const isSingle = missingNames.length === 1
    parts.push(
      `${missingNames.join(", ")} ${isSingle ? "is" : "are"} missing. Please attach ${isSingle ? "it" : "them"} again or remove ${isSingle ? "it" : "them"}.`
    )
  }

  return parts.join(" ")
}

type UploadResult = {
  id: string
  url: string | null
  name: string
}

export function EventBuilder({ events, setEvents, complaints, setComplaints, userId, initialDraft, onDraftChange }: EventBuilderProps) {
  const [isAdding, setIsAdding] = useState(Boolean(initialDraft?.isAdding))
  const [editingId, setEditingId] = useState<string | null>(initialDraft?.editingId ?? null)
  const [useExactDate, setUseExactDate] = useState(initialDraft?.useExactDate ?? true)
  const restoredEvent = initialDraft?.currentEvent
    ? { ...emptyCurrentEvent(), ...initialDraft.currentEvent }
    : emptyCurrentEvent()
  const restoredAttachments = restoredEvent.attachments || []
  const keptDraftAttachments = restoredAttachments.filter((attachment) => Boolean(attachment.url))
  const droppedUnsavedAttachments = restoredAttachments.length !== keptDraftAttachments.length

  const [currentEvent, setCurrentEvent] = useState<Partial<TimelineEvent>>({
    ...restoredEvent,
    attachments: keptDraftAttachments
  })
  
  // Store actual File objects for upload, keyed by attachment id
  const [filesToUpload, setFilesToUpload] = useState<PendingUpload[]>([])
  const [uploadingIds, setUploadingIds] = useState<string[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(
    droppedUnsavedAttachments
      ? "Some attachments were not uploaded yet and need to be added again."
      : null
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [missingFieldLabels, setMissingFieldLabels] = useState<string[]>([])
  const attachmentsRef = useRef<EventAttachment[]>(keptDraftAttachments)
  const filesToUploadRef = useRef<PendingUpload[]>([])
  const uploadingIdsRef = useRef<string[]>([])
  const failedUploadNamesRef = useRef<string[]>([])
  const uploadsInFlight = useRef(new Map<string, Promise<UploadResult>>())
  const uploadSessionRef = useRef(0)
  
  // Complaint tracking state
  const [showComplaintQuestion, setShowComplaintQuestion] = useState(Boolean(initialDraft?.showComplaintQuestion))
  const [isCreatingNewComplaint, setIsCreatingNewComplaint] = useState(Boolean(initialDraft?.isCreatingNewComplaint))
  const [selectedComplaintId, setSelectedComplaintId] = useState<string>(initialDraft?.selectedComplaintId || "")
  const [newComplaint, setNewComplaint] = useState<Partial<Complaint>>(
    initialDraft?.newComplaint ? { ...emptyNewComplaint(), ...initialDraft.newComplaint } : emptyNewComplaint()
  )

  // Company response state
  const [showCompanyResponseQuestion, setShowCompanyResponseQuestion] = useState(Boolean(initialDraft?.showCompanyResponseQuestion))
  const [companyDidRespond, setCompanyDidRespond] = useState<boolean | null>(
    initialDraft?.companyDidRespond ?? null
  )
  const [companyResponseDate, setCompanyResponseDate] = useState(initialDraft?.companyResponseDate || "")
  const [useExactCompanyResponseDate, setUseExactCompanyResponseDate] = useState(initialDraft?.useExactCompanyResponseDate ?? true)
  const [companyResponseDetails, setCompanyResponseDetails] = useState(initialDraft?.companyResponseDetails || "")

  useEffect(() => {
    if (!onDraftChange) return

    if (!isAdding) {
      onDraftChange(null)
      return
    }

    onDraftChange({
      isAdding,
      editingId,
      useExactDate,
      currentEvent,
      showComplaintQuestion,
      isCreatingNewComplaint,
      selectedComplaintId,
      newComplaint,
      showCompanyResponseQuestion,
      companyDidRespond,
      companyResponseDate,
      useExactCompanyResponseDate,
      companyResponseDetails
    })
  }, [
    isAdding,
    editingId,
    useExactDate,
    currentEvent,
    showComplaintQuestion,
    isCreatingNewComplaint,
    selectedComplaintId,
    newComplaint,
    showCompanyResponseQuestion,
    companyDidRespond,
    companyResponseDate,
    useExactCompanyResponseDate,
    companyResponseDetails,
    onDraftChange
  ])

  const eventTypes = [
    { value: "harassment", label: "Harassment/Discrimination" },
    { value: "wrongful-termination", label: "Wrongful Termination" },
    { value: "wage-violation", label: "Wage/Hour Violation" },
    { value: "safety-violation", label: "Safety Violation" },
    { value: "retaliation", label: "Retaliation" },
    { value: "policy-violation", label: "Policy Violation" },
    { value: "other", label: "Other" }
  ]

  // File handling functions
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const validateFile = (file: File): boolean => {
    const allowedTypes = [
      'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/bmp', 'image/webp',
      'application/pdf',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain', 'application/rtf'
    ];
    
    const maxSize = 10 * 1024 * 1024; // 10MB
    
    if (!allowedTypes.includes(file.type)) {
      alert(`File type not allowed: ${file.name}. Please upload images, PDFs, or text documents only.`);
      return false;
    }
    
    if (file.size > maxSize) {
      alert(`File too large: ${file.name}. Maximum size is 10MB.`);
      return false;
    }
    
    return true;
  };

  const syncUploadError = () => {
    setUploadError(
      failedUploadNamesRef.current.length > 0
        ? buildUploadError(failedUploadNamesRef.current, [])
        : null
    )
  }

  const startAttachmentUpload = (item: PendingUpload) => {
    const existing = uploadsInFlight.current.get(item.attachmentId)
    if (existing) return existing

    const session = uploadSessionRef.current
    failedUploadNamesRef.current = failedUploadNamesRef.current.filter((name) => name !== item.file.name)
    syncUploadError()
    if (!uploadingIdsRef.current.includes(item.attachmentId)) {
      uploadingIdsRef.current = [...uploadingIdsRef.current, item.attachmentId]
      setUploadingIds(uploadingIdsRef.current)
    }

    const promise = uploadFile(item.file, userId, item.attachmentId)
      .then((url) => ({ id: item.attachmentId, url, name: item.file.name }))
      .catch((error) => {
        console.error(`Error uploading file ${item.file.name}:`, error)
        return { id: item.attachmentId, url: null, name: item.file.name }
      })
      .then((result) => {
        if (session !== uploadSessionRef.current) {
          return result
        }

        const stillAttached = attachmentsRef.current.some((attachment) => attachment.id === result.id)
        if (!stillAttached) {
          return result
        }

        if (result.url) {
          attachmentsRef.current = attachmentsRef.current.map((attachment) =>
            attachment.id === result.id ? { ...attachment, url: result.url! } : attachment
          )
          filesToUploadRef.current = filesToUploadRef.current.filter((entry) => entry.attachmentId !== result.id)
          failedUploadNamesRef.current = failedUploadNamesRef.current.filter((name) => name !== result.name)
          setCurrentEvent((prev) => ({
            ...prev,
            attachments: attachmentsRef.current
          }))
          setFilesToUpload(filesToUploadRef.current)
        } else if (!failedUploadNamesRef.current.includes(result.name)) {
          failedUploadNamesRef.current = [...failedUploadNamesRef.current, result.name]
        }

        syncUploadError()
        return result
      })
      .finally(() => {
        uploadsInFlight.current.delete(item.attachmentId)
        if (session === uploadSessionRef.current) {
          uploadingIdsRef.current = uploadingIdsRef.current.filter((id) => id !== item.attachmentId)
          setUploadingIds(uploadingIdsRef.current)
        }
      })

    uploadsInFlight.current.set(item.attachmentId, promise)
    return promise
  }

  const retryFailedUploads = () => {
    filesToUploadRef.current.forEach((item) => {
      if (!uploadingIdsRef.current.includes(item.attachmentId)) {
        void startAttachmentUpload(item)
      }
    })
  }

  useEffect(() => {
    filesToUpload.forEach((item) => {
      const alreadyUploaded = attachmentsRef.current.some(
        (attachment) => attachment.id === item.attachmentId && Boolean(attachment.url)
      )
      const alreadyFailed = failedUploadNamesRef.current.includes(item.file.name)
      const alreadyUploading = uploadingIdsRef.current.includes(item.attachmentId)

      if (!alreadyUploaded && !alreadyFailed && !alreadyUploading) {
        void startAttachmentUpload(item)
      }
    })
  }, [filesToUpload])

  const finishPendingUploads = async () => {
    const pending = [...filesToUploadRef.current]
    const results = await Promise.all(pending.map((item) => startAttachmentUpload(item)))
    const urls = new Map(results.filter((result) => result.url).map((result) => [result.id, result.url!]))
    const attachments = attachmentsRef.current.map((attachment) =>
      urls.has(attachment.id) ? { ...attachment, url: urls.get(attachment.id) } : attachment
    )
    attachmentsRef.current = attachments
    const failedNames = results.filter((result) => !result.url).map((result) => result.name)
    const resultIds = new Set(results.map((result) => result.id))
    const missingNames = attachments
      .filter((attachment) => !attachment.url && !resultIds.has(attachment.id))
      .map((attachment) => attachment.name)

    return {
      attachments,
      failedNames,
      missingNames
    }
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    const newAttachments: EventAttachment[] = [];
    const newFiles: PendingUpload[] = [];

    Array.from(files).forEach((file) => {
      if (validateFile(file)) {
        const attachmentId = Date.now().toString() + Math.random().toString(36).substr(2, 9);
        newAttachments.push({
          id: attachmentId,
          name: file.name,
          type: file.type,
          size: file.size
        });
        newFiles.push({ attachmentId, file });
      }
    });

    if (newAttachments.length > 0) {
      attachmentsRef.current = [...attachmentsRef.current, ...newAttachments]
      filesToUploadRef.current = [...filesToUploadRef.current, ...newFiles]
      setCurrentEvent(prev => ({
        ...prev,
        attachments: attachmentsRef.current
      }));
      setFilesToUpload(filesToUploadRef.current);
      newFiles.forEach((item) => {
        void startAttachmentUpload(item)
      })
    }

    // Reset the input
    event.target.value = '';
  };

  const removeAttachment = (attachmentId: string) => {
    const removed = attachmentsRef.current.find((attachment) => attachment.id === attachmentId)
    attachmentsRef.current = attachmentsRef.current.filter((attachment) => attachment.id !== attachmentId)
    filesToUploadRef.current = filesToUploadRef.current.filter((item) => item.attachmentId !== attachmentId)
    if (removed) {
      failedUploadNamesRef.current = failedUploadNamesRef.current.filter((name) => name !== removed.name)
    }
    setCurrentEvent(prev => ({
      ...prev,
      attachments: attachmentsRef.current
    }));
    setFilesToUpload(filesToUploadRef.current);
    syncUploadError()
  }

  const applyComplaintLink = (
    eventId: string,
    eventDate: string,
    previousComplaintId?: string
  ) => {
    if (!currentEvent.didComplain) {
      if (previousComplaintId) {
        setComplaints(prev => prev.map(complaint =>
          complaint.id === previousComplaintId
            ? {
                ...complaint,
                relatedEventIds: (complaint.relatedEventIds || []).filter(id => id !== eventId),
                updatedAt: new Date().toISOString()
              }
            : complaint
        ))
      }

      return {
        complaintId: "",
        complaintTo: "",
        complaintDate: ""
      }
    }

    if (
      isCreatingNewComplaint &&
      newComplaint.title &&
      newComplaint.description &&
      newComplaint.complaintTo &&
      newComplaint.complaintDate
    ) {
      const newComplaintData: Complaint = {
        id: Date.now().toString() + "_complaint",
        userId: userId,
        title: newComplaint.title,
        description: newComplaint.description,
        approximateDate: eventDate,
        complaintTo: newComplaint.complaintTo,
        complaintDate: newComplaint.complaintDate,
        relatedEventIds: [eventId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }

      setComplaints(prev => {
        const updated = previousComplaintId
          ? prev.map(complaint =>
              complaint.id === previousComplaintId
                ? {
                    ...complaint,
                    relatedEventIds: (complaint.relatedEventIds || []).filter(id => id !== eventId),
                    updatedAt: new Date().toISOString()
                  }
                : complaint
            )
          : prev

        return [...updated, newComplaintData]
      })

      return {
        complaintId: newComplaintData.id || "",
        complaintTo: newComplaintData.complaintTo,
        complaintDate: newComplaintData.complaintDate
      }
    }

    const linkedComplaintId = selectedComplaintId || currentEvent.complaintId || ""
    if (linkedComplaintId) {
      const linkedComplaint = complaints.find(complaint => complaint.id === linkedComplaintId)

      setComplaints(prev => prev.map(complaint => {
        let relatedEventIds = complaint.relatedEventIds || []

        if (previousComplaintId && complaint.id === previousComplaintId && previousComplaintId !== linkedComplaintId) {
          relatedEventIds = relatedEventIds.filter(id => id !== eventId)
        }

        if (complaint.id === linkedComplaintId && !relatedEventIds.includes(eventId)) {
          relatedEventIds = [...relatedEventIds, eventId]
        }

        if (relatedEventIds !== complaint.relatedEventIds) {
          return {
            ...complaint,
            relatedEventIds,
            updatedAt: new Date().toISOString()
          }
        }

        return complaint
      }))

      return {
        complaintId: linkedComplaintId,
        complaintTo: linkedComplaint?.complaintTo || currentEvent.complaintTo || "",
        complaintDate: linkedComplaint?.complaintDate || currentEvent.complaintDate || ""
      }
    }

    return {
      complaintId: currentEvent.complaintId || "",
      complaintTo: currentEvent.complaintTo || "",
      complaintDate: currentEvent.complaintDate || ""
    }
  }

  const clearFieldError = (key: string, label: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setMissingFieldLabels((prev) => prev.filter((item) => item !== label))
  }

  const clearFieldErrors = (fields: { key: string; label: string }[]) => {
    const keys = new Set(fields.map((field) => field.key))
    const labels = new Set(fields.map((field) => field.label))
    setFieldErrors((prev) => {
      const next = { ...prev }
      keys.forEach((key) => {
        delete next[key]
      })
      return next
    })
    setMissingFieldLabels((prev) => prev.filter((item) => !labels.has(item)))
  }

  const complaintFieldErrors = [
    { key: "complaintTitle", label: "Complaint Title" },
    { key: "complaintDescription", label: "Complaint Description" },
    { key: "complaintTo", label: "Who did you complain to?" },
    { key: "complaintDate", label: "When did you complain?" }
  ]

  const companyResponseFieldErrors = [
    { key: "companyResponseDate", label: "Exact Response Date" },
    { key: "companyResponseDate", label: "Approximate Response Date" },
    { key: "companyResponseDetails", label: "What exactly did the company do?" }
  ]

  const getMissingRequiredFields = () => {
    const missing: { key: string; label: string; inputId: string }[] = []

    if (!currentEvent.type?.trim()) {
      missing.push({ key: "type", label: "Event Type", inputId: "eventType" })
    }
    if (!currentEvent.title?.trim()) {
      missing.push({ key: "title", label: "Event Title", inputId: "eventTitle" })
    }
    if (!currentEvent.description?.trim()) {
      missing.push({ key: "description", label: "Description", inputId: "eventDescription" })
    }
    if (!currentEvent.approximateDate?.trim()) {
      missing.push({
        key: "date",
        label: useExactDate ? "Exact Date" : "Approximate Date",
        inputId: useExactDate ? "eventDate" : "eventApproxDate"
      })
    }

    if (currentEvent.didComplain && isCreatingNewComplaint) {
      if (!newComplaint.title?.trim()) {
        missing.push({ key: "complaintTitle", label: "Complaint Title", inputId: "complaintTitle" })
      }
      if (!newComplaint.description?.trim()) {
        missing.push({ key: "complaintDescription", label: "Complaint Description", inputId: "complaintDescription" })
      }
      if (!newComplaint.complaintTo?.trim()) {
        missing.push({ key: "complaintTo", label: "Who did you complain to?", inputId: "complaintTo" })
      }
      if (!newComplaint.complaintDate?.trim()) {
        missing.push({ key: "complaintDate", label: "When did you complain?", inputId: "complaintDate" })
      }
    }

    if (currentEvent.didComplain && companyDidRespond === true) {
      if (!companyResponseDate.trim()) {
        missing.push({
          key: "companyResponseDate",
          label: useExactCompanyResponseDate ? "Exact Response Date" : "Approximate Response Date",
          inputId: useExactCompanyResponseDate ? "companyResponseDate" : "companyResponseApproxDate"
        })
      }
      if (!companyResponseDetails.trim()) {
        missing.push({
          key: "companyResponseDetails",
          label: "What exactly did the company do?",
          inputId: "companyResponseDetails"
        })
      }
    }

    return missing
  }

  const showMissingFieldErrors = (missing: { key: string; label: string; inputId: string }[]) => {
    const errors: Record<string, string> = {}
    missing.forEach((field) => {
      errors[field.key] = `${field.label} is required`
    })
    setFieldErrors(errors)
    setMissingFieldLabels(missing.map((field) => field.label))

    requestAnimationFrame(() => {
      const firstField = document.getElementById(missing[0].inputId)
      firstField?.scrollIntoView({ behavior: "smooth", block: "center" })
      if (firstField instanceof HTMLElement) {
        firstField.focus()
      }
    })
  }

  const fieldClassName = (key: string) =>
    fieldErrors[key] ? "border-red-500 dark:border-red-400" : ""

  const handleAddEvent = async () => {
    const missingFields = getMissingRequiredFields()
    if (missingFields.length > 0) {
      showMissingFieldErrors(missingFields)
      return
    }

    setFieldErrors({})
    setMissingFieldLabels([])
    if (currentEvent.type && currentEvent.title && currentEvent.description && currentEvent.approximateDate) {
      setIsSaving(true)
      try {
        const result = await finishPendingUploads()
        setCurrentEvent((prev) => ({
          ...prev,
          attachments: result.attachments
        }))

        if (result.failedNames.length > 0 || result.missingNames.length > 0) {
          setUploadError(buildUploadError(result.failedNames, result.missingNames))
          return
        }
        
        const newEventId = Date.now().toString()
        const complaintLink = applyComplaintLink(newEventId, currentEvent.approximateDate)

        const newEvent: TimelineEvent = {
          id: newEventId,
          type: currentEvent.type,
          title: currentEvent.title,
          description: currentEvent.description,
          approximateDate: currentEvent.approximateDate,
          details: currentEvent.details || {},
          attachments: savedAttachments(result.attachments),
          didComplain: currentEvent.didComplain || false,
          complaintTo: complaintLink.complaintTo,
          complaintDate: complaintLink.complaintDate,
          complaintId: complaintLink.complaintId,
          companyDidRespond: companyDidRespond === true,
          companyResponseDate: companyDidRespond === true ? companyResponseDate : "",
          companyResponseDetails: companyDidRespond === true ? companyResponseDetails : ""
        }
        
        // Add new event and maintain sorting
        const updatedEvents = [...events, newEvent];
        setEvents(sortTimelineEvents(updatedEvents));
        resetForm()
      } catch (error) {
        console.error("Error adding event:", error);
        setUploadError("Could not save this event. Please try again.");
      } finally {
        setIsSaving(false)
      }
    }
  }

  const handleEditEvent = async () => {
    const missingFields = getMissingRequiredFields()
    if (missingFields.length > 0) {
      showMissingFieldErrors(missingFields)
      return
    }

    setFieldErrors({})
    setMissingFieldLabels([])
    if (editingId && currentEvent.type && currentEvent.title && currentEvent.description && currentEvent.approximateDate) {
      setIsSaving(true)
      try {
        const result = await finishPendingUploads()
        setCurrentEvent((prev) => ({
          ...prev,
          attachments: result.attachments
        }))

        if (result.failedNames.length > 0 || result.missingNames.length > 0) {
          setUploadError(buildUploadError(result.failedNames, result.missingNames))
          return
        }
        
        const previousComplaintId = events.find(event => event.id === editingId)?.complaintId
        const complaintLink = applyComplaintLink(
          editingId,
          currentEvent.approximateDate,
          previousComplaintId
        )

        const updatedEvents = events.map(event => 
          event.id === editingId 
            ? { 
                ...event, 
                ...currentEvent, 
                attachments: savedAttachments(result.attachments),
                didComplain: currentEvent.didComplain || false,
                complaintId: complaintLink.complaintId,
                complaintTo: complaintLink.complaintTo,
                complaintDate: complaintLink.complaintDate,
                companyDidRespond: companyDidRespond === true,
                companyResponseDate: companyDidRespond === true ? companyResponseDate : "",
                companyResponseDetails: companyDidRespond === true ? companyResponseDetails : ""
              } as TimelineEvent
            : event
        )
        // Update events and maintain sorting
        setEvents(sortTimelineEvents(updatedEvents));
        resetForm()
      } catch (error) {
        console.error("Error editing event:", error);
        setUploadError("Could not save this event. Please try again.");
      } finally {
        setIsSaving(false)
      }
    }
  }

    const handleDeleteEvent = (id: string) => {
    // Delete event and maintain sorting
    const updatedEvents = events.filter(event => event.id !== id);
    setEvents(sortTimelineEvents(updatedEvents));
  }

  const startEdit = (event: TimelineEvent) => {
    uploadSessionRef.current += 1
    uploadsInFlight.current.clear()
    uploadingIdsRef.current = []
    failedUploadNamesRef.current = []
    attachmentsRef.current = event.attachments || []
    filesToUploadRef.current = []
    setCurrentEvent({
      ...event,
      attachments: event.attachments || []
    })
    setFilesToUpload([])
    setUploadingIds([])
    setUploadError(null)
    setFieldErrors({})
    setMissingFieldLabels([])
    setEditingId(event.id)
    setIsAdding(true)
    
    // Determine if the existing date is exact or approximate
    const parsedDate = new Date(event.approximateDate)
    const isExactDate = !isNaN(parsedDate.getTime()) && event.approximateDate.includes('-')
    setUseExactDate(isExactDate)
    
    // Set complaint tracking state
    setShowComplaintQuestion(event.didComplain || false)
    setIsCreatingNewComplaint(false)
    setSelectedComplaintId(event.complaintId || "")
    setNewComplaint(emptyNewComplaint())
    
    // Set company response state
    setCompanyDidRespond(event.companyDidRespond === true ? true : event.companyDidRespond === false ? false : null)
    setShowCompanyResponseQuestion(event.companyDidRespond === true)
    setCompanyResponseDate(event.companyResponseDate || "")
    setCompanyResponseDetails(event.companyResponseDetails || "")
    
    // Determine if company response date is exact or approximate
    if (event.companyResponseDate) {
      const parsedCompanyDate = new Date(event.companyResponseDate)
      const isExactCompanyDate = !isNaN(parsedCompanyDate.getTime()) && event.companyResponseDate.includes('-')
      setUseExactCompanyResponseDate(isExactCompanyDate)
    }
  }

  const resetForm = () => {
    uploadSessionRef.current += 1
    uploadsInFlight.current.clear()
    uploadingIdsRef.current = []
    failedUploadNamesRef.current = []
    attachmentsRef.current = []
    filesToUploadRef.current = []
    setCurrentEvent({
      ...emptyCurrentEvent(),
      complaintId: ""
    })
    setFilesToUpload([])
    setUploadingIds([])
    setIsSaving(false)
    setUploadError(null)
    setFieldErrors({})
    setMissingFieldLabels([])
    setIsAdding(false)
    setEditingId(null)
    setUseExactDate(true)
    setShowComplaintQuestion(false)
    setIsCreatingNewComplaint(false)
    setSelectedComplaintId("")
    setNewComplaint(emptyNewComplaint())
    setShowCompanyResponseQuestion(false)
    setCompanyDidRespond(null)
    setCompanyResponseDate("")
    setUseExactCompanyResponseDate(true)
    setCompanyResponseDetails("")
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">Timeline Events</h3>
        <Button onClick={() => setIsAdding(true)} className="flex items-center gap-2">
          <Plus className="h-4 w-4" />
          Add Event
        </Button>
      </div>

      {/* Add/Edit Event Form */}
      {isAdding && (
        <Card>
          <CardHeader>
            <CardTitle>{editingId ? "Edit Event" : "Add New Event"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="eventType">Event Type *</Label>
              <Select
                id="eventType"
                value={currentEvent.type || ""}
                onChange={(e) => {
                  setCurrentEvent({ ...currentEvent, type: e.target.value })
                  if (e.target.value.trim()) clearFieldError("type", "Event Type")
                }}
                required
                className={fieldClassName("type")}
                aria-invalid={Boolean(fieldErrors.type)}
              >
                <option value="">Select event type</option>
                {eventTypes.map(type => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </Select>
              {fieldErrors.type && (
                <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.type}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="eventTitle">Event Title *</Label>
              <Input
                id="eventTitle"
                value={currentEvent.title || ""}
                onChange={(e) => {
                  setCurrentEvent({ ...currentEvent, title: e.target.value })
                  if (e.target.value.trim()) clearFieldError("title", "Event Title")
                }}
                placeholder="Brief title of the incident"
                required
                className={fieldClassName("title")}
                aria-invalid={Boolean(fieldErrors.title)}
              />
              {fieldErrors.title && (
                <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.title}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="eventDescription">Description *</Label>
              <Textarea
                id="eventDescription"
                value={currentEvent.description || ""}
                onChange={(e) => {
                  setCurrentEvent({ ...currentEvent, description: e.target.value })
                  if (e.target.value.trim()) clearFieldError("description", "Description")
                }}
                placeholder="Detailed description of what happened..."
                className={`min-h-[100px] ${fieldClassName("description")}`}
                required
                aria-invalid={Boolean(fieldErrors.description)}
              />
              {fieldErrors.description && (
                <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.description}</p>
              )}
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Date Information *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dateType"
                      checked={useExactDate}
                      onChange={() => {
                        setUseExactDate(true)
                        setCurrentEvent({ ...currentEvent, approximateDate: "" })
                        clearFieldError("date", "Approximate Date")
                      }}
                      className="w-4 h-4 text-primary accent-primary"
                    />
                    <span className="text-sm text-foreground">I know the exact date</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dateType"
                      checked={!useExactDate}
                      onChange={() => {
                        setUseExactDate(false)
                        setCurrentEvent({ ...currentEvent, approximateDate: "" })
                        clearFieldError("date", "Exact Date")
                      }}
                      className="w-4 h-4 text-primary accent-primary"
                    />
                    <span className="text-sm text-foreground">I only remember approximately</span>
                  </label>
                </div>
              </div>

              {useExactDate ? (
                <div className="space-y-2">
                  <Label htmlFor="eventDate">Exact Date *</Label>
                  <Input
                    id="eventDate"
                    type="date"
                    value={currentEvent.approximateDate || ""}
                    onChange={(e) => {
                      setCurrentEvent({ ...currentEvent, approximateDate: e.target.value })
                      if (e.target.value.trim()) clearFieldError("date", "Exact Date")
                    }}
                    required
                    className={fieldClassName("date")}
                    aria-invalid={Boolean(fieldErrors.date)}
                  />
                  {fieldErrors.date && (
                    <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.date}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="eventApproxDate">Approximate Date *</Label>
                  <Input
                    id="eventApproxDate"
                    type="text"
                    value={currentEvent.approximateDate || ""}
                    onChange={(e) => {
                      setCurrentEvent({ ...currentEvent, approximateDate: e.target.value })
                      if (e.target.value.trim()) clearFieldError("date", "Approximate Date")
                    }}
                    placeholder="e.g., 'Summer 2023', 'Early March 2024', 'Around Christmas 2022'"
                    required
                    className={fieldClassName("date")}
                    aria-invalid={Boolean(fieldErrors.date)}
                  />
                  {fieldErrors.date && (
                    <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.date}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Examples: "Summer 2023", "Early March 2024", "Around Christmas 2022", "Late 2023", "Beginning of this year"
                  </p>
                </div>
              )}
            </div>

            {/* File Attachments */}
            <div className="space-y-2">
              <Label>Evidence Attachments</Label>
              <div className="border-2 border-dashed border-border rounded-lg p-4 text-center">
                <input
                  type="file"
                  id="file-upload"
                  multiple
                  accept=".jpg,.jpeg,.png,.gif,.bmp,.webp,.pdf,.doc,.docx,.txt,.rtf"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e)}
                />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <div className="space-y-2">
                    <div className="text-muted-foreground">
                      <svg className="mx-auto h-12 w-12 text-muted-foreground" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                        <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <span className="font-medium text-primary hover:text-primary/90">
                        Click to upload
                      </span>{" "}
                      or drag and drop
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Images (JPG, PNG, GIF), PDFs, and text documents (DOC, DOCX, TXT) up to 10MB each
                    </p>
                  </div>
                </label>
              </div>
              
              {/* Display uploaded files */}
              {currentEvent.attachments && currentEvent.attachments.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Attachments:</Label>
                  <div className="space-y-2">
                    {currentEvent.attachments.map((file) => {
                      const isUploading = uploadingIds.includes(file.id)
                      const isPending = filesToUpload.some((item) => item.attachmentId === file.id)
                      const hasFailed = Boolean(uploadError && isPending && !file.url && !isUploading)
                      const status = file.url
                        ? "Uploaded"
                        : isUploading || (isPending && !hasFailed)
                          ? "Uploading..."
                          : isPending
                            ? "Upload failed"
                            : "Missing file"

                      return (
                      <div key={file.id} className="flex items-center justify-between p-2 bg-muted rounded border border-border">
                        <div className="flex items-center space-x-2">
                          <span className="text-sm font-medium text-foreground">{file.name}</span>
                          <span className="text-xs text-muted-foreground">({formatFileSize(file.size)})</span>
                          <span className={`text-xs ${file.url || isUploading || (isPending && !hasFailed) ? "text-muted-foreground" : "text-red-600"}`}>{status}</span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => removeAttachment(file.id)}
                          className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                          disabled={isSaving}
                        >
                          Remove
                        </Button>
                      </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Complaint Tracking Section */}
            <div className="space-y-4 pt-6 border-t border-border">
              <div className="space-y-2">
                <Label className="text-base font-semibold">Complaint Tracking</Label>
                <p className="text-sm text-muted-foreground">
                  Did you complain about this incident? This helps track your complaint history.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="didComplain"
                      checked={currentEvent.didComplain === true}
                      onChange={() => {
                        setCurrentEvent({ ...currentEvent, didComplain: true })
                        setShowComplaintQuestion(true)
                      }}
                      className="w-4 h-4 text-primary accent-primary"
                    />
                    <span className="text-sm text-foreground">Yes, I complained about this</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="didComplain"
                      checked={currentEvent.didComplain === false}
                      onChange={() => {
                        setCurrentEvent({ ...currentEvent, didComplain: false, complaintTo: "", complaintDate: "", complaintId: "" })
                        setShowComplaintQuestion(false)
                        clearFieldErrors([...complaintFieldErrors, ...companyResponseFieldErrors])
                      }}
                      className="w-4 h-4 text-primary accent-primary"
                    />
                    <span className="text-sm text-foreground">No, I did not complain</span>
                  </label>
                </div>

                {currentEvent.didComplain && showComplaintQuestion && (
                  <div className="space-y-4 p-4 bg-muted rounded-lg">
                    <div className="space-y-2">
                      <Label>Is this complaint part of an existing complaint?</Label>
                      <div className="flex gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="complaintType"
                            checked={!isCreatingNewComplaint}
                            onChange={() => {
                              setIsCreatingNewComplaint(false)
                              setSelectedComplaintId("")
                              clearFieldErrors(complaintFieldErrors)
                            }}
                            className="w-4 h-4 text-primary accent-primary"
                          />
                          <span className="text-sm text-foreground">Yes, add to existing complaint</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="complaintType"
                            checked={isCreatingNewComplaint}
                            onChange={() => {
                              setIsCreatingNewComplaint(true)
                              setSelectedComplaintId("")
                            }}
                            className="w-4 h-4 text-primary accent-primary"
                          />
                          <span className="text-sm text-foreground">No, create new complaint</span>
                        </label>
                      </div>
                    </div>

                    {!isCreatingNewComplaint && complaints.length > 0 && (
                      <div className="space-y-2">
                        <Label htmlFor="existingComplaint">Select Existing Complaint</Label>
                        <Select
                          id="existingComplaint"
                          value={selectedComplaintId}
                          onChange={(e) => {
                            setSelectedComplaintId(e.target.value)
                            const complaint = complaints.find(c => c.id === e.target.value)
                            if (complaint) {
                              setCurrentEvent({
                                ...currentEvent,
                                complaintId: complaint.id,
                                complaintTo: complaint.complaintTo,
                                complaintDate: complaint.complaintDate
                              })
                            }
                          }}
                        >
                          <option value="">Select a complaint...</option>
                          {complaints.map(complaint => (
                            <option key={complaint.id} value={complaint.id}>
                              {complaint.title} - {complaint.complaintTo} ({complaint.approximateDate})
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}

                    {!isCreatingNewComplaint && complaints.length === 0 && (
                      <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-yellow-600 dark:text-yellow-400">⚠️</span>
                          <span className="text-sm font-medium text-yellow-800 dark:text-yellow-300">No Existing Complaints</span>
                        </div>
                        <p className="text-sm text-yellow-700 dark:text-yellow-400">
                          You don't have any existing complaints yet. Please select "No, create new complaint" to create your first complaint.
                        </p>
                      </div>
                    )}

                    {isCreatingNewComplaint && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="complaintTitle">Complaint Title *</Label>
                          <Input
                            id="complaintTitle"
                            value={newComplaint.title || ""}
                            onChange={(e) => {
                              setNewComplaint({ ...newComplaint, title: e.target.value })
                              if (e.target.value.trim()) clearFieldError("complaintTitle", "Complaint Title")
                            }}
                            placeholder="e.g., 'Harassment Complaint to HR'"
                            required
                            className={fieldClassName("complaintTitle")}
                            aria-invalid={Boolean(fieldErrors.complaintTitle)}
                          />
                          {fieldErrors.complaintTitle && (
                            <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.complaintTitle}</p>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="complaintDescription">Complaint Description *</Label>
                          <Textarea
                            id="complaintDescription"
                            value={newComplaint.description || ""}
                            onChange={(e) => {
                              setNewComplaint({ ...newComplaint, description: e.target.value })
                              if (e.target.value.trim()) clearFieldError("complaintDescription", "Complaint Description")
                            }}
                            placeholder="Describe what you complained about"
                            className={`min-h-[120px] ${fieldClassName("complaintDescription")}`}
                            required
                            aria-invalid={Boolean(fieldErrors.complaintDescription)}
                          />
                          {fieldErrors.complaintDescription && (
                            <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.complaintDescription}</p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            <strong>Please include:</strong>
                            <br />• What you complained about specifically
                            <br />• How you complained (phone call, email, in-person, text, etc.)
                            <br />• Who you spoke with or contacted
                            <br />• Whether you have copies of emails, messages, meeting notes, or other documentation
                            <br />• Any responses or reactions you received
                          </p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="complaintTo">Who did you complain to? *</Label>
                            <Input
                              id="complaintTo"
                              value={newComplaint.complaintTo || ""}
                              onChange={(e) => {
                                setNewComplaint({ ...newComplaint, complaintTo: e.target.value })
                                if (e.target.value.trim()) clearFieldError("complaintTo", "Who did you complain to?")
                              }}
                              placeholder="e.g., 'HR Department', 'Manager Name'"
                              required
                              className={fieldClassName("complaintTo")}
                              aria-invalid={Boolean(fieldErrors.complaintTo)}
                            />
                            {fieldErrors.complaintTo && (
                              <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.complaintTo}</p>
                            )}
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="complaintDate">When did you complain? *</Label>
                            <Input
                              id="complaintDate"
                              type="date"
                              value={newComplaint.complaintDate || ""}
                              onChange={(e) => {
                                setNewComplaint({ ...newComplaint, complaintDate: e.target.value })
                                if (e.target.value.trim()) clearFieldError("complaintDate", "When did you complain?")
                              }}
                              required
                              className={fieldClassName("complaintDate")}
                              aria-invalid={Boolean(fieldErrors.complaintDate)}
                            />
                            {fieldErrors.complaintDate && (
                              <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.complaintDate}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {!isCreatingNewComplaint && selectedComplaintId && (
                      <div className="space-y-2">
                        <Label>Complaint Details</Label>
                        <div className="p-3 bg-card rounded border border-border text-sm">
                          <p className="text-foreground"><strong>Complaint:</strong> {complaints.find(c => c.id === selectedComplaintId)?.title}</p>
                          <p className="text-foreground"><strong>Complained to:</strong> {currentEvent.complaintTo}</p>
                          <p className="text-foreground"><strong>Date:</strong> {currentEvent.complaintDate}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Company Response Section */}
            {currentEvent.didComplain && (
              <div className="space-y-4 pt-6 border-t border-border">
                <div className="space-y-2">
                  <Label className="text-base font-semibold">Company Response</Label>
                  <p className="text-sm text-muted-foreground">
                    Did the company do anything about the incident?
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="companyResponse"
                        checked={companyDidRespond === true}
                        onChange={() => {
                          setCompanyDidRespond(true)
                          setShowCompanyResponseQuestion(true)
                        }}
                        className="w-4 h-4 text-primary accent-primary"
                      />
                      <span className="text-sm text-foreground">Yes, the company responded</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="companyResponse"
                        checked={companyDidRespond === false}
                        onChange={() => {
                          setCompanyDidRespond(false)
                          setShowCompanyResponseQuestion(false)
                          setCompanyResponseDate("")
                          setCompanyResponseDetails("")
                          clearFieldErrors(companyResponseFieldErrors)
                        }}
                        className="w-4 h-4 text-primary accent-primary"
                      />
                      <span className="text-sm text-foreground">No, the company did not respond</span>
                    </label>
                  </div>

                  {companyDidRespond && showCompanyResponseQuestion && (
                    <div className="space-y-4 p-4 bg-muted rounded-lg">
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label>When did the company respond? *</Label>
                          <div className="flex gap-4">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="companyResponseDateType"
                                checked={useExactCompanyResponseDate}
                                onChange={() => {
                                  setUseExactCompanyResponseDate(true)
                                  setCompanyResponseDate("")
                                  clearFieldError("companyResponseDate", "Approximate Response Date")
                                }}
                                className="w-4 h-4 text-primary accent-primary"
                              />
                              <span className="text-sm text-foreground">I know the exact date</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name="companyResponseDateType"
                                checked={!useExactCompanyResponseDate}
                                onChange={() => {
                                  setUseExactCompanyResponseDate(false)
                                  setCompanyResponseDate("")
                                  clearFieldError("companyResponseDate", "Exact Response Date")
                                }}
                                className="w-4 h-4 text-primary accent-primary"
                              />
                              <span className="text-sm text-foreground">I only remember approximately</span>
                            </label>
                          </div>
                        </div>

                        {useExactCompanyResponseDate ? (
                          <div className="space-y-2">
                            <Label htmlFor="companyResponseDate">Exact Response Date *</Label>
                            <Input
                              id="companyResponseDate"
                              type="date"
                              value={companyResponseDate}
                              onChange={(e) => {
                                setCompanyResponseDate(e.target.value)
                                if (e.target.value.trim()) clearFieldError("companyResponseDate", "Exact Response Date")
                              }}
                              required={companyDidRespond === true}
                              className={fieldClassName("companyResponseDate")}
                              aria-invalid={Boolean(fieldErrors.companyResponseDate)}
                            />
                            {fieldErrors.companyResponseDate && (
                              <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.companyResponseDate}</p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <Label htmlFor="companyResponseApproxDate">Approximate Response Date *</Label>
                            <Input
                              id="companyResponseApproxDate"
                              type="text"
                              value={companyResponseDate}
                              onChange={(e) => {
                                setCompanyResponseDate(e.target.value)
                                if (e.target.value.trim()) clearFieldError("companyResponseDate", "Approximate Response Date")
                              }}
                              placeholder="e.g., 'Summer 2023', 'Early March 2024', 'Around Christmas 2022'"
                              required={companyDidRespond === true}
                              className={fieldClassName("companyResponseDate")}
                              aria-invalid={Boolean(fieldErrors.companyResponseDate)}
                            />
                            {fieldErrors.companyResponseDate && (
                              <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.companyResponseDate}</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Examples: "Summer 2023", "Early March 2024", "Around Christmas 2022", "Late 2023", "Beginning of this year"
                            </p>
                          </div>
                        )}

                        <div className="space-y-2">
                          <Label htmlFor="companyResponseDetails">What exactly did the company do? *</Label>
                          <Textarea
                            id="companyResponseDetails"
                            value={companyResponseDetails}
                            onChange={(e) => {
                              setCompanyResponseDetails(e.target.value)
                              if (e.target.value.trim()) clearFieldError("companyResponseDetails", "What exactly did the company do?")
                            }}
                            placeholder="Describe what the company did in response to your complaint"
                            className={`min-h-[120px] ${fieldClassName("companyResponseDetails")}`}
                            required={companyDidRespond === true}
                            aria-invalid={Boolean(fieldErrors.companyResponseDetails)}
                          />
                          {fieldErrors.companyResponseDetails && (
                            <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.companyResponseDetails}</p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            <strong>Please include:</strong>
                            <br />• What the company did specifically in response to your complaint
                            <br />• Who took action regarding your report (name, job title, department)
                            <br />• How you found out about the action taken (phone call, email, in-person meeting, etc.)
                            <br />• Any documentation you have (emails, messages, meeting notes, etc.)
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {isSaving && (
              <p className="text-sm text-muted-foreground">Uploading attachments and saving this event...</p>
            )}

            {uploadError && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 space-y-3">
                <p className="text-sm text-red-700 dark:text-red-300">{uploadError}</p>
                <Button
                  type="button"
                  onClick={retryFailedUploads}
                  disabled={isSaving || uploadingIds.length > 0}
                >
                  Retry upload
                </Button>
              </div>
            )}

            {missingFieldLabels.length > 0 && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800">
                <p className="text-sm font-medium text-red-700 dark:text-red-300">
                  Please fill in the missing required fields:
                </p>
                <ul className="mt-2 list-disc pl-5 text-sm text-red-700 dark:text-red-300">
                  {missingFieldLabels.map((label) => (
                    <li key={label}>{label}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex gap-2">
              <Button 
                onClick={editingId ? handleEditEvent : handleAddEvent}
                disabled={isSaving}
              >
                {isSaving ? "Saving..." : editingId ? "Update Event" : "Add Event"}
              </Button>
              <Button variant="outline" onClick={resetForm} disabled={isSaving}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Events List */}
      <div className="space-y-4">
        {events.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">
            No events added yet. Click "Add Event" to get started.
          </p>
        ) : (
          events.map((event) => (
            <Card key={event.id}>
              <CardContent className="pt-6">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="bg-primary/10 text-primary text-xs px-2 py-1 rounded">
                        {eventTypes.find(t => t.value === event.type)?.label || event.type}
                      </span>
                      <span className="text-sm text-muted-foreground">{event.approximateDate}</span>
                    </div>
                    <h4 className="font-semibold mb-2 text-foreground">{event.title}</h4>
                    <p className="text-sm text-muted-foreground">{event.description}</p>
                    
                    {/* Display attachments if any */}
                    {savedAttachments(event.attachments).length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs text-muted-foreground mb-1">Attachments:</p>
                        <div className="flex flex-wrap gap-1">
                          {savedAttachments(event.attachments).map((attachment) => (
                            <span
                              key={attachment.id}
                              className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-primary/10 text-primary"
                            >
                              📎 {attachment.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 ml-4">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => startEdit(event)}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDeleteEvent(event.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {events.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {events.length} event{events.length !== 1 ? 's' : ''} added to your timeline.
        </p>
      )}
    </div>
  )
}