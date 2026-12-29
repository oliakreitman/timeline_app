"use client";

import React, { useState } from "react";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "@hello-pangea/dnd";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Edit, GripVertical, X } from "lucide-react";

interface TimelineEvent {
  id: string;
  type: string;
  title: string;
  description: string;
  approximateDate: string;
  details: Record<string, any>;
  attachments?: Array<{
    id: string;
    name: string;
    type: string;
    size: number;
    url?: string;
  }>;
  complaintId?: string;
  didComplain?: boolean;
  complaintTo?: string;
  complaintDate?: string;
  companyDidRespond?: boolean;
  companyResponseDate?: string;
  companyResponseDetails?: string;
}

interface AdminEventBuilderProps {
  events: TimelineEvent[];
  setEvents: (events: TimelineEvent[]) => void;
  isEditing: boolean;
}

const eventTypes = [
  { value: "harassment", label: "Harassment/Discrimination" },
  { value: "wrongful-termination", label: "Wrongful Termination" },
  { value: "wage-violation", label: "Wage/Hour Violation" },
  { value: "safety-violation", label: "Safety Violation" },
  { value: "retaliation", label: "Retaliation" },
  { value: "policy-violation", label: "Policy Violation" },
  { value: "other", label: "Other" },
];

export function AdminEventBuilder({
  events,
  setEvents,
  isEditing,
}: AdminEventBuilderProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [useExactDate, setUseExactDate] = useState(true);
  const [currentEvent, setCurrentEvent] = useState<Partial<TimelineEvent>>({
    type: "",
    title: "",
    description: "",
    approximateDate: "",
    details: {},
    attachments: [],
    didComplain: false,
    complaintTo: "",
    complaintDate: "",
  });

  // Company response state
  const [companyDidRespond, setCompanyDidRespond] = useState<boolean | null>(null);
  const [companyResponseDate, setCompanyResponseDate] = useState("");
  const [useExactCompanyResponseDate, setUseExactCompanyResponseDate] = useState(true);
  const [companyResponseDetails, setCompanyResponseDetails] = useState("");

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination || !isEditing) return;

    const items = Array.from(events);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);

    setEvents(items);
  };

  const handleAddEvent = () => {
    if (
      currentEvent.type &&
      currentEvent.title &&
      currentEvent.description &&
      currentEvent.approximateDate
    ) {
      const newEvent: TimelineEvent = {
        id: Date.now().toString(),
        type: currentEvent.type,
        title: currentEvent.title,
        description: currentEvent.description,
        approximateDate: currentEvent.approximateDate,
        details: currentEvent.details || {},
        attachments: currentEvent.attachments || [],
        didComplain: currentEvent.didComplain || false,
        complaintTo: currentEvent.complaintTo || "",
        complaintDate: currentEvent.complaintDate || "",
        complaintId: currentEvent.complaintId || "",
        companyDidRespond: companyDidRespond === true,
        companyResponseDate: companyDidRespond === true ? companyResponseDate : "",
        companyResponseDetails: companyDidRespond === true ? companyResponseDetails : "",
      };

      setEvents([...events, newEvent]);
      resetForm();
    } else {
      alert("Please fill in all required fields: Event Type, Title, Description, and Date.");
    }
  };

  const handleEditEvent = () => {
    if (
      editingId &&
      currentEvent.type &&
      currentEvent.title &&
      currentEvent.description &&
      currentEvent.approximateDate
    ) {
      const updatedEvents = events.map((event) =>
        event.id === editingId
          ? {
              ...event,
              ...currentEvent,
              companyDidRespond: companyDidRespond === true,
              companyResponseDate: companyDidRespond === true ? companyResponseDate : "",
              companyResponseDetails: companyDidRespond === true ? companyResponseDetails : "",
            } as TimelineEvent
          : event
      );
      setEvents(updatedEvents);
      resetForm();
    }
  };

  const handleDeleteEvent = (id: string) => {
    if (confirm("Are you sure you want to delete this event?")) {
      setEvents(events.filter((event) => event.id !== id));
    }
  };

  const startEdit = (event: TimelineEvent) => {
    setCurrentEvent(event);
    setEditingId(event.id);
    setIsAdding(true);

    const parsedDate = new Date(event.approximateDate);
    const isExactDate = !isNaN(parsedDate.getTime()) && event.approximateDate.includes("-");
    setUseExactDate(isExactDate);

    setCompanyDidRespond(
      event.companyDidRespond === true ? true : event.companyDidRespond === false ? false : null
    );
    setCompanyResponseDate(event.companyResponseDate || "");
    setCompanyResponseDetails(event.companyResponseDetails || "");

    if (event.companyResponseDate) {
      const parsedCompanyDate = new Date(event.companyResponseDate);
      const isExactCompanyDate =
        !isNaN(parsedCompanyDate.getTime()) && event.companyResponseDate.includes("-");
      setUseExactCompanyResponseDate(isExactCompanyDate);
    }
  };

  const resetForm = () => {
    setCurrentEvent({
      type: "",
      title: "",
      description: "",
      approximateDate: "",
      details: {},
      attachments: [],
      didComplain: false,
      complaintTo: "",
      complaintDate: "",
      complaintId: "",
    });
    setIsAdding(false);
    setEditingId(null);
    setUseExactDate(true);
    setCompanyDidRespond(null);
    setCompanyResponseDate("");
    setUseExactCompanyResponseDate(true);
    setCompanyResponseDetails("");
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const formatDateForInput = (dateString?: string) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "";
    return date.toISOString().split("T")[0];
  };

  return (
    <div className="space-y-4">
      {/* Add Event Button - Only show when editing */}
      {isEditing && !isAdding && (
        <div className="flex justify-end">
          <Button onClick={() => setIsAdding(true)} className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Add Event
          </Button>
        </div>
      )}

      {/* Add/Edit Event Form */}
      {isAdding && isEditing && (
        <Card className="border-2 border-blue-200 bg-blue-50">
          <CardHeader className="pb-3">
            <div className="flex justify-between items-center">
              <CardTitle className="text-lg">
                {editingId ? "Edit Event" : "Add New Event"}
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={resetForm}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="eventType">Event Type *</Label>
                <Select
                  id="eventType"
                  value={currentEvent.type || ""}
                  onChange={(e) => setCurrentEvent({ ...currentEvent, type: e.target.value })}
                >
                  <option value="">Select event type</option>
                  {eventTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="eventTitle">Event Title *</Label>
                <Input
                  id="eventTitle"
                  value={currentEvent.title || ""}
                  onChange={(e) => setCurrentEvent({ ...currentEvent, title: e.target.value })}
                  placeholder="Brief title of the incident"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="eventDescription">Description *</Label>
              <Textarea
                id="eventDescription"
                value={currentEvent.description || ""}
                onChange={(e) =>
                  setCurrentEvent({ ...currentEvent, description: e.target.value })
                }
                placeholder="Detailed description of what happened..."
                className="min-h-[100px]"
              />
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
                        setUseExactDate(true);
                        setCurrentEvent({ ...currentEvent, approximateDate: "" });
                      }}
                      className="w-4 h-4"
                    />
                    <span className="text-sm">Exact date</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dateType"
                      checked={!useExactDate}
                      onChange={() => {
                        setUseExactDate(false);
                        setCurrentEvent({ ...currentEvent, approximateDate: "" });
                      }}
                      className="w-4 h-4"
                    />
                    <span className="text-sm">Approximate</span>
                  </label>
                </div>
              </div>

              {useExactDate ? (
                <div className="space-y-2">
                  <Input
                    type="date"
                    value={formatDateForInput(currentEvent.approximateDate) || currentEvent.approximateDate || ""}
                    onChange={(e) =>
                      setCurrentEvent({ ...currentEvent, approximateDate: e.target.value })
                    }
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <Input
                    type="text"
                    value={currentEvent.approximateDate || ""}
                    onChange={(e) =>
                      setCurrentEvent({ ...currentEvent, approximateDate: e.target.value })
                    }
                    placeholder="e.g., 'Summer 2023', 'Early March 2024'"
                  />
                </div>
              )}
            </div>

            {/* Complaint Tracking */}
            <div className="space-y-4 pt-4 border-t">
              <div className="space-y-2">
                <Label>Did the user complain about this incident?</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="didComplain"
                      checked={currentEvent.didComplain === true}
                      onChange={() => setCurrentEvent({ ...currentEvent, didComplain: true })}
                      className="w-4 h-4"
                    />
                    <span className="text-sm">Yes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="didComplain"
                      checked={currentEvent.didComplain === false}
                      onChange={() =>
                        setCurrentEvent({
                          ...currentEvent,
                          didComplain: false,
                          complaintTo: "",
                          complaintDate: "",
                        })
                      }
                      className="w-4 h-4"
                    />
                    <span className="text-sm">No</span>
                  </label>
                </div>
              </div>

              {currentEvent.didComplain && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 bg-white rounded border">
                  <div className="space-y-2">
                    <Label>Complained To</Label>
                    <Input
                      value={currentEvent.complaintTo || ""}
                      onChange={(e) =>
                        setCurrentEvent({ ...currentEvent, complaintTo: e.target.value })
                      }
                      placeholder="e.g., HR, Manager name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Complaint Date</Label>
                    <Input
                      type="date"
                      value={formatDateForInput(currentEvent.complaintDate) || ""}
                      onChange={(e) =>
                        setCurrentEvent({ ...currentEvent, complaintDate: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Company Response */}
            {currentEvent.didComplain && (
              <div className="space-y-4 pt-4 border-t">
                <div className="space-y-2">
                  <Label>Did the company respond?</Label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="companyResponse"
                        checked={companyDidRespond === true}
                        onChange={() => setCompanyDidRespond(true)}
                        className="w-4 h-4"
                      />
                      <span className="text-sm">Yes</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="companyResponse"
                        checked={companyDidRespond === false}
                        onChange={() => {
                          setCompanyDidRespond(false);
                          setCompanyResponseDate("");
                          setCompanyResponseDetails("");
                        }}
                        className="w-4 h-4"
                      />
                      <span className="text-sm">No</span>
                    </label>
                  </div>
                </div>

                {companyDidRespond && (
                  <div className="space-y-4 p-3 bg-white rounded border">
                    <div className="space-y-2">
                      <Label>Response Date</Label>
                      <div className="flex gap-4 mb-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="responseDateType"
                            checked={useExactCompanyResponseDate}
                            onChange={() => {
                              setUseExactCompanyResponseDate(true);
                              setCompanyResponseDate("");
                            }}
                            className="w-4 h-4"
                          />
                          <span className="text-sm">Exact</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="responseDateType"
                            checked={!useExactCompanyResponseDate}
                            onChange={() => {
                              setUseExactCompanyResponseDate(false);
                              setCompanyResponseDate("");
                            }}
                            className="w-4 h-4"
                          />
                          <span className="text-sm">Approximate</span>
                        </label>
                      </div>
                      {useExactCompanyResponseDate ? (
                        <Input
                          type="date"
                          value={companyResponseDate}
                          onChange={(e) => setCompanyResponseDate(e.target.value)}
                        />
                      ) : (
                        <Input
                          type="text"
                          value={companyResponseDate}
                          onChange={(e) => setCompanyResponseDate(e.target.value)}
                          placeholder="e.g., 'Summer 2023'"
                        />
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label>Response Details</Label>
                      <Textarea
                        value={companyResponseDetails}
                        onChange={(e) => setCompanyResponseDetails(e.target.value)}
                        placeholder="What did the company do?"
                        className="min-h-[80px]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-4">
              <Button onClick={editingId ? handleEditEvent : handleAddEvent}>
                {editingId ? "Update Event" : "Add Event"}
              </Button>
              <Button variant="outline" onClick={resetForm}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Events List with Drag & Drop */}
      {events.length === 0 ? (
        <p className="text-gray-500 text-center py-8">No events recorded</p>
      ) : isEditing ? (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="events">
            {(provided, snapshot) => (
              <div
                {...provided.droppableProps}
                ref={provided.innerRef}
                className={`space-y-3 ${snapshot.isDraggingOver ? "bg-blue-50 rounded-lg p-2" : ""}`}
              >
                {events.map((event, index) => (
                  <Draggable key={event.id} draggableId={event.id} index={index}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.draggableProps}
                        className={`border rounded-lg p-4 bg-white ${
                          snapshot.isDragging ? "shadow-lg ring-2 ring-blue-400" : ""
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            {...provided.dragHandleProps}
                            className="mt-1 cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600"
                          >
                            <GripVertical className="h-5 w-5" />
                          </div>
                          <div className="flex-1">
                            <div className="flex justify-between items-start">
                              <div>
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded">
                                    #{index + 1}
                                  </span>
                                  <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                                    {eventTypes.find((t) => t.value === event.type)?.label ||
                                      event.type}
                                  </span>
                                </div>
                                <h4 className="font-medium text-gray-900">{event.title}</h4>
                                <p className="text-sm text-gray-500">
                                  {formatDate(event.approximateDate)}
                                </p>
                              </div>
                              <div className="flex gap-2">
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
                                  className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                            <p className="text-gray-700 text-sm mt-2">{event.description}</p>
                            {event.didComplain && (
                              <div className="mt-3 p-2 bg-blue-50 rounded text-sm">
                                <p className="font-medium text-blue-800">Complaint Filed</p>
                                <p className="text-blue-700">To: {event.complaintTo || "N/A"}</p>
                                {event.complaintDate && (
                                  <p className="text-blue-700">
                                    Date: {formatDate(event.complaintDate)}
                                  </p>
                                )}
                                {event.companyDidRespond !== undefined && (
                                  <p className="text-blue-700">
                                    Company Response: {event.companyDidRespond ? "Yes" : "No"}
                                  </p>
                                )}
                              </div>
                            )}
                            {event.attachments && event.attachments.some((attachment) => Boolean(attachment.url)) && (
                              <div className="mt-2">
                                <p className="text-xs text-gray-500">
                                  {event.attachments.filter((attachment) => Boolean(attachment.url)).length} attachment(s)
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      ) : (
        <div className="space-y-3">
          {events.map((event, index) => (
            <div key={event.id} className="border rounded-lg p-4">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded">
                      #{index + 1}
                    </span>
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                      {eventTypes.find((t) => t.value === event.type)?.label || event.type}
                    </span>
                  </div>
                  <h4 className="font-medium text-gray-900">{event.title}</h4>
                  <p className="text-sm text-gray-500">{formatDate(event.approximateDate)}</p>
                </div>
              </div>
              <p className="text-gray-700 text-sm">{event.description}</p>
              {event.didComplain && (
                <div className="mt-3 p-2 bg-blue-50 rounded text-sm">
                  <p className="font-medium text-blue-800">Complaint Filed</p>
                  <p className="text-blue-700">To: {event.complaintTo || "N/A"}</p>
                  {event.complaintDate && (
                    <p className="text-blue-700">Date: {formatDate(event.complaintDate)}</p>
                  )}
                  {event.companyDidRespond !== undefined && (
                    <p className="text-blue-700">
                      Company Response: {event.companyDidRespond ? "Yes" : "No"}
                    </p>
                  )}
                  {event.companyResponseDetails && (
                    <p className="text-blue-700 mt-1">Details: {event.companyResponseDetails}</p>
                  )}
                </div>
              )}
              {event.attachments && event.attachments.some((attachment) => Boolean(attachment.url)) && (
                <div className="mt-3 pt-3 border-t">
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    Attachments ({event.attachments.filter((attachment) => Boolean(attachment.url)).length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {event.attachments.filter((attachment) => Boolean(attachment.url)).map((attachment) => (
                      <a
                        key={attachment.id}
                        href={attachment.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-xs bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded"
                      >
                        📎 {attachment.name}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {events.length > 0 && isEditing && (
        <p className="text-sm text-gray-500 text-center">
          Drag events to reorder them. {events.length} event{events.length !== 1 ? "s" : ""} total.
        </p>
      )}
    </div>
  );
}
