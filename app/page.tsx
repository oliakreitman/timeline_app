"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { ContactForm } from "@/components/contact-form"
import { EmployerForm } from "@/components/employer-form"
import { EventBuilder } from "@/components/event-builder"
import { WitnessBuilder } from "@/components/witness-builder"
import { TimelineReview } from "@/components/timeline-review"
import { AuthDemo } from "@/components/auth/auth-demo"
import { SuccessModal } from "@/components/ui/success-modal"
import { useAuth } from "@/lib/auth-context"
import { saveTimelineSubmission, saveTimelineDraft, getUserTimelineSubmission, TimelineSubmission, InProgressEventDraft } from "@/lib/database"
import { sortTimelineEvents } from "@/lib/utils"
import { isUserAuthenticated } from "@/lib/auth"
import { FormCache, CACHE_KEYS } from "@/lib/cache"
import { Witness, normalizeWitnesses } from "@/lib/witnesses"
import { Scale } from "lucide-react"
import Image from "next/image"

export interface ContactInfo {
  firstName: string
  lastName: string
  email: string
  phone: string
  address: string
  birthday: string
  emergencyContactName: string
  emergencyContactPhone: string
}

export interface EmployerInfo {
  companyName: string
  location: string
  jobTitle: string
  startDate: string
  endDate: string
  payRate: string
  employmentType: string
  useExactStartDate?: boolean
  useExactEndDate?: boolean
}

export interface TimelineEvent {
  id: string
  type: string
  title: string
  description: string
  approximateDate: string
  details: Record<string, any>
  attachments?: Array<{
    id: string
    name: string
    type: string
    size: number
    url?: string
  }>
  complaintId?: string // Link to complaint if this event was part of a complaint
  didComplain?: boolean // Whether user complained about this incident
  complaintTo?: string // Who they complained to
  complaintDate?: string // When they complained
  companyDidRespond?: boolean // Whether company responded to the complaint
  companyResponseDate?: string // When company responded
  companyResponseDetails?: string // What company did in response
}

export interface Complaint {
  id?: string
  userId: string
  title: string
  description: string
  approximateDate: string
  complaintTo: string
  complaintDate: string
  relatedEventIds: string[]
  createdAt: string
  updatedAt: string
}

export type { Witness }

interface Step {
  id: number
  title: string
  description?: string
}

const steps: Step[] = [
  { id: 1, title: "Contact Information", description: "Your personal details" },
  { id: 2, title: "Employer Information", description: "Workplace details" },
  { id: 3, title: "Timeline Events", description: "Add workplace incidents" },
  { id: 4, title: "Witnesses", description: "People who saw, heard, or know what happened" },
  { id: 5, title: "Review & Submit" },
]

const emptyContactInfo = (): ContactInfo => ({
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  address: "",
  birthday: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
})

const emptyEmployerInfo = (): EmployerInfo => ({
  companyName: "",
  location: "",
  jobTitle: "",
  startDate: "",
  endDate: "",
  payRate: "",
  employmentType: "",
})

const hasText = (value?: string) => Boolean(value && value.trim())

const hasDraftContent = (
  contactInfo: ContactInfo,
  employerInfo: EmployerInfo,
  events: TimelineEvent[],
  complaints: Complaint[],
  witnesses: Witness[],
  noWitnesses: boolean,
  currentStep: number,
  inProgressEvent: InProgressEventDraft | null
) => {
  const contactFilled = Object.values(contactInfo).some((value) => hasText(value))
  const employerFilled = Object.values(employerInfo).some((value) =>
    typeof value === "string" ? hasText(value) : Boolean(value)
  )
  const inProgressFilled = Boolean(
    inProgressEvent?.isAdding && (
      hasText(inProgressEvent.currentEvent?.type) ||
      hasText(inProgressEvent.currentEvent?.title) ||
      hasText(inProgressEvent.currentEvent?.description) ||
      hasText(inProgressEvent.currentEvent?.approximateDate) ||
      (inProgressEvent.currentEvent?.attachments && inProgressEvent.currentEvent.attachments.length > 0) ||
      hasText(inProgressEvent.newComplaint?.title) ||
      hasText(inProgressEvent.companyResponseDetails)
    )
  )

  return contactFilled || employerFilled || events.length > 0 || complaints.length > 0 || witnesses.length > 0 || noWitnesses || currentStep > 1 || inProgressFilled
}

export default function IntakeForm() {
  const { user, userProfile, loading: authLoading } = useAuth()
  const [showAuthDemo, setShowAuthDemo] = useState(false)
  const [currentStep, setCurrentStep] = useState(1)
  const [contactInfo, setContactInfo] = useState<ContactInfo>(emptyContactInfo())
  const [employerInfo, setEmployerInfo] = useState<EmployerInfo>(emptyEmployerInfo())
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [complaints, setComplaints] = useState<Complaint[]>([])
  const [witnesses, setWitnesses] = useState<Witness[]>([])
  const [noWitnesses, setNoWitnesses] = useState(false)
  const [witnessFormOpen, setWitnessFormOpen] = useState(false)
  const [inProgressEvent, setInProgressEvent] = useState<InProgressEventDraft | null>(null)
  const [existingSubmission, setExistingSubmission] = useState<TimelineSubmission | null>(null)
  const [loading, setLoading] = useState(false)
  const [draftHydrated, setDraftHydrated] = useState(false)
  const [draftLoadFailed, setDraftLoadFailed] = useState(false)
  const [draftSaveState, setDraftSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [successMessage, setSuccessMessage] = useState("")
  const [successIsUpdate, setSuccessIsUpdate] = useState(false)
  const [isEditingSubmittedTimeline, setIsEditingSubmittedTimeline] = useState(false)
  const skipDraftSaveRef = useRef(false)
  const wasSignedInRef = useRef(false)
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestDraftRef = useRef({
    userId: "",
    draftHydrated: false,
    draftLoadFailed: false,
    isSubmittedTimeline: false,
    contactInfo: emptyContactInfo(),
    employerInfo: emptyEmployerInfo(),
    events: [] as TimelineEvent[],
    complaints: [] as Complaint[],
    witnesses: [] as Witness[],
    noWitnesses: false,
    currentStep: 1,
    inProgressEvent: null as InProgressEventDraft | null,
  })

  const isSubmittedTimeline = existingSubmission?.status === "submitted" || existingSubmission?.status === "reviewed"

  const handleInProgressDraftChange = useCallback((draft: InProgressEventDraft | null) => {
    setInProgressEvent(draft)
  }, [])

  const progress = (currentStep / steps.length) * 100

  const resetFormState = () => {
    setCurrentStep(1)
    setContactInfo(emptyContactInfo())
    setEmployerInfo(emptyEmployerInfo())
    setEvents([])
    setComplaints([])
    setWitnesses([])
    setNoWitnesses(false)
    setWitnessFormOpen(false)
    setInProgressEvent(null)
    setExistingSubmission(null)
    setDraftHydrated(false)
    setDraftLoadFailed(false)
    setDraftSaveState("idle")
    setIsEditingSubmittedTimeline(false)
  }

  // Load existing timeline or account draft when user signs in
  useEffect(() => {
    const loadExistingTimeline = async () => {
      if (authLoading) {
        return
      }

      if (!user) {
        resetFormState()
        return
      }

      setLoading(true)
      setDraftHydrated(false)
      setDraftLoadFailed(false)
      skipDraftSaveRef.current = true
      try {
        const submission = await getUserTimelineSubmission(user.uid)
        if (submission) {
          setExistingSubmission(submission)
          setContactInfo({
            firstName: submission.contactInfo?.firstName || "",
            lastName: submission.contactInfo?.lastName || "",
            email: submission.contactInfo?.email || "",
            phone: submission.contactInfo?.phone || "",
            address: submission.contactInfo?.address || "",
            birthday: submission.contactInfo?.birthday || "",
            emergencyContactName: submission.contactInfo?.emergencyContactName || "",
            emergencyContactPhone: submission.contactInfo?.emergencyContactPhone || "",
          })
          setEmployerInfo({
            ...emptyEmployerInfo(),
            ...(submission.employerInfo || {}),
          })
          const sortedEvents = sortTimelineEvents(
            [...(submission.events || [])].map((event) => ({
              ...event,
              attachments: (event.attachments || []).filter((attachment) => Boolean(attachment.url)),
            }))
          )
          setEvents(sortedEvents)
          setComplaints(submission.complaints || [])
          const loadedWitnesses = normalizeWitnesses(submission.witnesses)
          setWitnesses(loadedWitnesses)
          setNoWitnesses(Boolean(submission.noWitnesses) && loadedWitnesses.length === 0)

          if (submission.status === "draft") {
            setCurrentStep(submission.currentStep && submission.currentStep >= 1 && submission.currentStep <= 5 ? submission.currentStep : 1)
            setInProgressEvent(submission.inProgressEvent || null)
            setIsEditingSubmittedTimeline(false)
          } else {
            setCurrentStep(1)
            setInProgressEvent(null)
            setIsEditingSubmittedTimeline(true)
          }
        } else {
          const cachedContactInfo = FormCache.get<ContactInfo>(CACHE_KEYS.CONTACT_INFO, user.uid)
          const cachedEmployerInfo = FormCache.get<EmployerInfo>(CACHE_KEYS.EMPLOYER_INFO, user.uid)
          const cachedEvents = FormCache.get<TimelineEvent[]>(CACHE_KEYS.EVENTS, user.uid)
          const cachedComplaints = FormCache.get<Complaint[]>(CACHE_KEYS.COMPLAINTS, user.uid)
          const cachedWitnesses = FormCache.get<Witness[]>(CACHE_KEYS.WITNESSES, user.uid)
          const cachedNoWitnesses = FormCache.get<boolean>(CACHE_KEYS.NO_WITNESSES, user.uid)
          const cachedStep = FormCache.get<number>(CACHE_KEYS.CURRENT_STEP, user.uid)

          if (cachedContactInfo) setContactInfo(cachedContactInfo)
          if (cachedEmployerInfo) setEmployerInfo(cachedEmployerInfo)
          if (cachedEvents) {
            setEvents(
              cachedEvents.map((event) => ({
                ...event,
                attachments: (event.attachments || []).filter((attachment) => Boolean(attachment.url)),
              }))
            )
          }
          if (cachedComplaints) setComplaints(cachedComplaints)
          if (cachedWitnesses) setWitnesses(normalizeWitnesses(cachedWitnesses))
          if (cachedNoWitnesses) setNoWitnesses(true)
          if (cachedStep && cachedStep >= 1 && cachedStep <= 5) setCurrentStep(cachedStep)
        }
      } catch (error) {
        console.error("Error loading existing timeline:", error)
        setDraftLoadFailed(true)
        setDraftSaveState("error")
      } finally {
        setLoading(false)
        setDraftHydrated(true)
        skipDraftSaveRef.current = false
      }
    }

    loadExistingTimeline()
  }, [user, authLoading])

  // Keep a short-lived local cache as a same-browser backup
  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.CONTACT_INFO, contactInfo, user.uid)
    }
  }, [contactInfo, user, draftHydrated])

  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.EMPLOYER_INFO, employerInfo, user.uid)
    }
  }, [employerInfo, user, draftHydrated])

  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.EVENTS, events, user.uid)
    }
  }, [events, user, draftHydrated])

  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.COMPLAINTS, complaints, user.uid)
    }
  }, [complaints, user, draftHydrated])

  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.WITNESSES, witnesses, user.uid)
    }
  }, [witnesses, user, draftHydrated])

  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.NO_WITNESSES, noWitnesses, user.uid)
    }
  }, [noWitnesses, user, draftHydrated])

  useEffect(() => {
    if (user && draftHydrated) {
      FormCache.set(CACHE_KEYS.CURRENT_STEP, currentStep, user.uid)
    }
  }, [currentStep, user, draftHydrated])

  // Save the draft to the client's account so it can be restored on any device
  useEffect(() => {
    if (!user || !draftHydrated || draftLoadFailed || skipDraftSaveRef.current || isSubmittedTimeline) {
      return
    }

    if (!hasDraftContent(contactInfo, employerInfo, events, complaints, witnesses, noWitnesses, currentStep, inProgressEvent)) {
      return
    }

    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current)
    }

    setDraftSaveState("saving")
    draftSaveTimerRef.current = setTimeout(async () => {
      try {
        const draftId = await saveTimelineDraft({
          userId: user.uid,
          contactInfo,
          employerInfo,
          events,
          complaints,
          witnesses,
          noWitnesses,
          currentStep,
          inProgressEvent,
        })
        setExistingSubmission((prev) => {
          if (prev?.id === draftId && prev.status === "draft") {
            return prev
          }
          return {
            id: draftId,
            userId: user.uid,
            contactInfo,
            employerInfo,
            events,
            complaints,
            witnesses,
            noWitnesses,
            currentStep,
            inProgressEvent,
            status: "draft",
            submittedAt: prev?.submittedAt || "",
            updatedAt: new Date().toISOString(),
          }
        })
        setDraftSaveState("saved")
      } catch (error) {
        console.error("Error autosaving timeline draft:", error)
        setDraftSaveState("error")
      }
    }, 800)

    return () => {
      if (draftSaveTimerRef.current) {
        clearTimeout(draftSaveTimerRef.current)
      }
    }
  }, [user, draftHydrated, draftLoadFailed, isSubmittedTimeline, contactInfo, employerInfo, events, complaints, witnesses, noWitnesses, currentStep, inProgressEvent])

  latestDraftRef.current = {
    userId: user?.uid || "",
    draftHydrated,
    draftLoadFailed,
    isSubmittedTimeline,
    contactInfo,
    employerInfo,
    events,
    complaints,
    witnesses,
    noWitnesses,
    currentStep,
    inProgressEvent,
  }

  useEffect(() => {
    const flushDraft = () => {
      const latest = latestDraftRef.current
      if (!latest.userId || !latest.draftHydrated || latest.draftLoadFailed || latest.isSubmittedTimeline || skipDraftSaveRef.current) {
        return
      }
      if (!hasDraftContent(latest.contactInfo, latest.employerInfo, latest.events, latest.complaints, latest.witnesses, latest.noWitnesses, latest.currentStep, latest.inProgressEvent)) {
        return
      }
      void saveTimelineDraft({
        userId: latest.userId,
        contactInfo: latest.contactInfo,
        employerInfo: latest.employerInfo,
        events: latest.events,
        complaints: latest.complaints,
        witnesses: latest.witnesses,
        noWitnesses: latest.noWitnesses,
        currentStep: latest.currentStep,
        inProgressEvent: latest.inProgressEvent,
      })
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushDraft()
      }
    }

    window.addEventListener("pagehide", flushDraft)
    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      window.removeEventListener("pagehide", flushDraft)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [])

  // Show auth demo when no user, hide when user logs in
  useEffect(() => {
    if (authLoading) {
      return
    }

    if (!user) {
      wasSignedInRef.current = false
      setShowAuthDemo(true)
      FormCache.clear()
    } else if (!wasSignedInRef.current) {
      wasSignedInRef.current = true
      setShowAuthDemo(false)
    }
  }, [user, authLoading])

  // Validate contact information
  const validateContactInfo = (): boolean => {
    const { firstName, lastName, email, phone, address, birthday, emergencyContactName, emergencyContactPhone } = contactInfo
    const missingFields: string[] = []
    
    if (!firstName?.trim()) missingFields.push("First Name")
    if (!lastName?.trim()) missingFields.push("Last Name")
    if (!email?.trim()) {
      missingFields.push("Email Address")
    } else {
      // Email format validation
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(email)) {
        alert("Please enter a valid email address")
        return false
      }
    }
    if (!phone?.trim()) {
      missingFields.push("Phone Number")
    } else {
      // Phone format validation
      const phoneRegex = /^\(\d{3}\) \d{3}-\d{4}$/
      if (!phoneRegex.test(phone)) {
        alert("Please enter a valid phone number in format: (555) 123-4567")
        return false
      }
    }
    if (!address?.trim()) missingFields.push("Address")
    if (!birthday?.trim()) missingFields.push("Birthday")
    if (!emergencyContactName?.trim()) missingFields.push("Emergency Contact Name")
    if (!emergencyContactPhone?.trim()) {
      missingFields.push("Emergency Contact Phone")
    } else {
      // Emergency phone format validation
      const phoneRegex = /^\(\d{3}\) \d{3}-\d{4}$/
      if (!phoneRegex.test(emergencyContactPhone)) {
        alert("Please enter a valid emergency contact phone number in format: (555) 123-4567")
        return false
      }
    }
    
    if (missingFields.length > 0) {
      alert(`Please fill in the following required fields:\n\n• ${missingFields.join('\n• ')}`)
      return false
    }
    
    return true
  }

  // Validate employer information
  const validateEmployerInfo = (): boolean => {
    const { companyName, location, jobTitle, startDate, employmentType } = employerInfo
    const missingFields: string[] = []
    
    if (!companyName?.trim()) missingFields.push("Company Name")
    if (!location?.trim()) missingFields.push("Company Location")
    if (!jobTitle?.trim()) missingFields.push("Job Title")
    if (!startDate?.trim()) missingFields.push("Start Date")
    if (!employmentType?.trim()) missingFields.push("Employment Type")
    
    if (missingFields.length > 0) {
      alert(`Please fill in the following required fields:\n\n• ${missingFields.join('\n• ')}`)
      return false
    }
    
    return true
  }

  const handleNext = () => {
    // Validate current step before proceeding
    if (currentStep === 1) {
      if (!validateContactInfo()) {
        return
      }
    } else if (currentStep === 2) {
      if (!validateEmployerInfo()) {
        return
      }
    } else if (currentStep === 3) {
      if (events.length === 0) {
        alert("Please add at least one timeline event before proceeding")
        return
      }
    } else if (currentStep === 4) {
      if (witnessFormOpen) {
        alert("Please save or cancel the person you are adding before continuing")
        return
      }
      if (witnesses.length === 0 && !noWitnesses) {
        alert("Please add a witness, or choose \"I can't think of any witnesses\"")
        return
      }
    }

    if (currentStep < steps.length) {
      setCurrentStep(currentStep + 1)
    }
  }

  const startTimelineUpdate = () => {
    setIsEditingSubmittedTimeline(true)
    setCurrentStep(1)
    setShowSuccessModal(false)
  }

  const handlePrevious = () => {
    if (currentStep > 1) {
      if (isSubmittedTimeline) {
        setIsEditingSubmittedTimeline(true)
      }
      setCurrentStep(currentStep - 1)
    }
  }

  const handleSubmit = async () => {
    if (!user) {
      alert("Please sign in to submit your timeline");
      return;
    }

    // A submitted timeline on the review page should open for edits first.
    // Saving happens after the client changes something and returns to review.
    if (isSubmittedTimeline && !isEditingSubmittedTimeline) {
      startTimelineUpdate()
      return
    }

    // Final validation before submission
    if (!validateContactInfo()) {
      alert("Please complete all required contact information fields");
      setCurrentStep(1);
      return;
    }

    if (!validateEmployerInfo()) {
      alert("Please complete all required employer information fields");
      setCurrentStep(2);
      return;
    }

    if (events.length === 0) {
      alert("Please add at least one timeline event");
      setCurrentStep(3);
      return;
    }

    if (witnessFormOpen) {
      alert("Please save or cancel the person you are adding before submitting");
      setCurrentStep(4);
      return;
    }

    if (witnesses.length === 0 && !noWitnesses) {
      alert("Please add a witness, or choose \"I can't think of any witnesses\"");
      setCurrentStep(4);
      return;
    }

    // Check if user's authentication is still valid
    const isAuthenticated = await isUserAuthenticated();
    if (!isAuthenticated) {
      alert("Your session has expired. Please sign in again.");
      setShowAuthDemo(true);
      return;
    }

    skipDraftSaveRef.current = true
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current)
    }

    setLoading(true);
    try {
      const submissionData = {
        userId: user.uid,
        contactInfo,
        employerInfo,
        events,
        complaints,
        witnesses,
        noWitnesses: witnesses.length === 0,
        status: 'submitted' as const,
        currentStep: 5,
        inProgressEvent: null
      };

      const submissionId = await saveTimelineSubmission(submissionData);
      
      // Update the existing submission state
      setExistingSubmission({
        id: submissionId,
        ...submissionData,
        submittedAt: existingSubmission?.submittedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      setInProgressEvent(null)
      setIsEditingSubmittedTimeline(false)

      // Send email notification
      try {
        const emailResponse = await fetch('/api/send-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            timelineData: submissionData,
            userEmail: user.email,
            userName: userProfile?.firstName && userProfile?.lastName 
              ? `${userProfile.firstName} ${userProfile.lastName}`
              : userProfile?.displayName || user.email
          }),
        });

        const emailResult = await emailResponse.json();
        
        if (emailResponse.ok && emailResult.success) {
          console.log('Email notification sent successfully');
        } else {
          console.warn(`Email notification failed: ${emailResult.message}`);
          alert(`Timeline saved successfully, but email notification failed: ${emailResult.message}`);
        }
      } catch (emailError) {
        console.error('Error sending email notification:', emailError);
        alert('Timeline saved successfully, but email notification failed. Please check the console for details.');
      }

      // Clear cache after successful submission
      FormCache.clear(user.uid);
      
      // Show success modal
      setSuccessIsUpdate(isSubmittedTimeline);
      setSuccessMessage(isSubmittedTimeline ? "Timeline updated successfully! You can review or change it under \"Account\" page" : "Timeline submitted successfully! You can review or change it under \"Account\" page");
      setShowSuccessModal(true);
    } catch (error) {
      console.error("Error submitting timeline:", error);
      
      // Check if it's an authentication error
      if (error instanceof Error && error.message.includes('auth/invalid-credential')) {
        alert("Your session has expired. Please sign in again.");
        // Force re-authentication
        setShowAuthDemo(true);
      } else {
        alert("Error submitting timeline. Please try again.");
      }
    } finally {
      setLoading(false);
      skipDraftSaveRef.current = false
    }
  }


  if (authLoading || (user && !draftHydrated && !showAuthDemo)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-xl text-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  // Show authentication demo if user is not signed in or if showAuthDemo is true
  if (!user || showAuthDemo) {
    return (
      <AuthDemo
        onBackToApp={() => setShowAuthDemo(false)}
        onEditTimeline={() => {
          setShowAuthDemo(false)
          if (isSubmittedTimeline) {
            startTimelineUpdate()
          }
        }}
      />
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-card border-b border-border">
        <div className="max-w-4xl mx-auto px-4 py-6">
          {/* User info if signed in */}
          {user && (
            <div className="flex justify-between items-center mb-4">
              <div className="text-sm text-muted-foreground">
                Welcome, {userProfile?.firstName && userProfile?.lastName 
                  ? `${userProfile.firstName} ${userProfile.lastName}`
                  : userProfile?.displayName || user.email}
                {!isSubmittedTimeline && draftSaveState !== "idle" && (
                  <span className="ml-3">
                    {draftSaveState === "saving" && "Saving draft..."}
                    {draftSaveState === "saved" && "Draft saved"}
                    {draftSaveState === "error" && "Draft could not be saved"}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAuthDemo(true)}
                >
                  Account
                </Button>
              </div>
            </div>
          )}
          
          <div className="text-center mb-6">
            <div className="flex justify-center mb-4">
              <Image
                src="/kreitman-law-logo.png"
                alt="Kreitman Law, LLC Logo"
                width={96}
                height={96}
                quality={100}
                priority
                className="h-16 w-auto"
                style={{ objectFit: 'contain' }}
              />
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-2">
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>
                Step {currentStep} of {steps.length}
              </span>
              <span>{Math.round(progress)}% Complete</span>
            </div>
            <Progress value={progress} className="h-2" />
          </div>

          {/* Step Indicator */}
          <div className="flex justify-between mt-4">
            {steps.map((step) => (
              <div
                key={step.id}
                className={`flex-1 text-center ${step.id <= currentStep ? "text-primary" : "text-muted-foreground"}`}
              >
                <div
                  className={`w-8 h-8 rounded-full mx-auto mb-2 flex items-center justify-center text-sm font-medium ${
                    step.id <= currentStep ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {step.id}
                </div>
                <div className="text-xs font-medium">{step.title}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{steps[currentStep - 1].title}</CardTitle>
            {steps[currentStep - 1].description && (
              <p className="text-muted-foreground">{steps[currentStep - 1].description}</p>
            )}
          </CardHeader>
          <CardContent>
            {currentStep === 1 && <ContactForm contactInfo={contactInfo} setContactInfo={setContactInfo} />}

            {currentStep === 2 && <EmployerForm employerInfo={employerInfo} setEmployerInfo={setEmployerInfo} />}

            {currentStep === 3 && (
              <EventBuilder
                events={events}
                setEvents={setEvents}
                complaints={complaints}
                setComplaints={setComplaints}
                userId={user?.uid || ''}
                initialDraft={inProgressEvent}
                onDraftChange={handleInProgressDraftChange}
              />
            )}

            {currentStep === 4 && (
              <WitnessBuilder
                events={events}
                witnesses={witnesses}
                setWitnesses={setWitnesses}
                noWitnesses={noWitnesses}
                setNoWitnesses={setNoWitnesses}
                onFormOpenChange={setWitnessFormOpen}
              />
            )}

            {currentStep === 5 && (
              <TimelineReview
                contactInfo={contactInfo}
                employerInfo={employerInfo}
                events={events}
                setEvents={setEvents}
                complaints={complaints}
                witnesses={witnesses}
              />
            )}

            {/* Navigation */}
            <div className="flex justify-between mt-8 pt-6 border-t border-border">
              <Button variant="outline" onClick={handlePrevious} disabled={currentStep === 1}>
                Previous
              </Button>

              {currentStep < steps.length ? (
                <Button onClick={handleNext}>
                  Next Page
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={loading}
                  className="bg-green-600 hover:bg-green-700 text-white dark:bg-green-700 dark:hover:bg-green-800"
                >
                  {loading ? "Saving..." : isSubmittedTimeline ? "Update Timeline" : "Submit Timeline"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      
      {/* Success Modal */}
      <SuccessModal
        isOpen={showSuccessModal}
        onClose={() => setShowSuccessModal(false)}
        title={successIsUpdate ? "Timeline Updated!" : "Timeline Submitted!"}
        message={successMessage}
        isUpdate={successIsUpdate}
      />
    </div>
  )
}