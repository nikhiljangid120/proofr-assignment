import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react'
import type { EmailVerification, OutreachItem, RankedFounder, UserProfile } from './types'

type Step = 'background' | 'people' | 'compose' | 'tracker'

export default function App() {
  const [step, setStep] = useState<Step>('background')

  // Step 1: Background state
  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [hometown, setHometown] = useState('Jaipur, Rajasthan')
  const [outsideWork, setOutsideWork] = useState(
    'Solving 500+ DSA problems, contributing to GSSoC open-source, and building MCP gateways & hybrid RAG pipelines.'
  )
  const [interests, setInterests] = useState('Agentic AI, Developer Tools, TypeScript, NestJS, RAG, Fintech')
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [resumeError, setResumeError] = useState<string | null>(null)

  // Step 2: Matching state
  const [founders, setFounders] = useState<RankedFounder[]>([])
  const [matching, setMatching] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sectorFilter, setSectorFilter] = useState('All')

  // Step 3: Compose & Profile View state
  const [selectedFounder, setSelectedFounder] = useState<RankedFounder | null>(null)
  const [emailStyle, setEmailStyle] = useState<'default' | 'shorter' | 'technical' | 'story'>('default')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [verification, setVerification] = useState<EmailVerification | null>(null)
  const [generatingEmail, setGeneratingEmail] = useState(false)
  const [testRecipient, setTestRecipient] = useState('')
  const [useOwnGmail, setUseOwnGmail] = useState(false)
  const [smtpUser, setSmtpUser] = useState('')
  const [smtpAppPassword, setSmtpAppPassword] = useState('')
  const [sending, setSending] = useState(false)
  const [sendSuccess, setSendSuccess] = useState<{ message: string; previewUrl?: string } | null>(null)

  // Step 4: Tracker state
  const [outreachList, setOutreachList] = useState<OutreachItem[]>([])
  const [expandedOutreachId, setExpandedOutreachId] = useState<number | null>(null)

  const fetchOutreach = async () => {
    try {
      const res = await fetch('/api/outreach')
      if (res.ok) {
        const data = await res.json()
        setOutreachList(data.items || [])
      }
    } catch {
      // ignore on initial load if backend starting
    }
  }

  useEffect(() => {
    fetchOutreach()
  }, [])

  const handleExtractProfile = async (useSample = false) => {
    if (!useSample && !resumeFile) {
      setResumeError('Please upload a PDF/TXT resume first, or click "Load Sample Resume".')
      return
    }
    setResumeError(null)
    setExtracting(true)
    try {
      const form = new FormData()
      if (resumeFile && !useSample) {
        form.append('resume', resumeFile)
      } else {
        form.append('use_sample', 'true')
      }
      form.append('name', name)
      form.append('hometown', hometown)
      form.append('outside_work', outsideWork)
      form.append('interests', interests)

      const res = await fetch('/api/profile/extract', { method: 'POST', body: form })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setResumeError(err.detail || 'Failed to parse resume.')
        return
      }
      const data = await res.json()
      setProfile(data.profile)
      if (!testRecipient && data.profile?.email) {
        setTestRecipient(data.profile.email)
      }
    } finally {
      setExtracting(false)
    }
  }

  const handleFindFounders = async () => {
    if (!profile && !resumeFile) {
      setResumeError('Resume is required! Upload your PDF/TXT resume or click "Load Sample Resume" to continue.')
      return
    }
    setResumeError(null)
    let activeProfile = profile
    if (!activeProfile) {
      setExtracting(true)
      const form = new FormData()
      if (resumeFile) form.append('resume', resumeFile)
      form.append('name', name)
      form.append('hometown', hometown)
      form.append('outside_work', outsideWork)
      form.append('interests', interests)
      const res = await fetch('/api/profile/extract', { method: 'POST', body: form })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setResumeError(err.detail || 'Failed to parse resume.')
        setExtracting(false)
        return
      }
      const data = await res.json()
      activeProfile = data.profile
      setProfile(activeProfile)
      if (!testRecipient && activeProfile?.email) setTestRecipient(activeProfile.email)
      setExtracting(false)
    }

    setMatching(true)
    try {
      const res = await fetch('/api/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: activeProfile }),
      })
      const data = await res.json()
      setFounders(data.ranked_founders || [])
      setStep('people')
    } finally {
      setMatching(false)
    }
  }

  const openFounderCompose = async (
    founder: RankedFounder,
    style: 'default' | 'shorter' | 'technical' | 'story' = 'default'
  ) => {
    if (!profile) return
    setSelectedFounder(founder)
    setEmailStyle(style)
    setSendSuccess(null)
    setStep('compose')
    setGeneratingEmail(true)
    try {
      const res = await fetch('/api/email/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile,
          startup_id: founder.id,
          style,
          matched_skills: founder.matched_skills,
          primary_connection: founder.primary_connection,
        }),
      })
      const data = await res.json()
      setSubject(data.draft.subject)
      setBody(data.draft.body)
      setVerification(data.email_verification)
    } finally {
      setGeneratingEmail(false)
    }
  }

  const handleTestSend = async () => {
    if (!selectedFounder || !verification) return
    const recipient = testRecipient.trim() || profile?.email || 'test@example.com'
    setSending(true)
    setSendSuccess(null)
    try {
      const res = await fetch('/api/outreach/test-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startup_id: selectedFounder.id,
          founder_name: selectedFounder.founder_name,
          company: selectedFounder.company,
          role: selectedFounder.role,
          inferred_email: verification.likely_email,
          test_recipient: recipient,
          subject,
          body,
          attach_filename: profile?.attach_filename || undefined,
          smtp_user: useOwnGmail ? smtpUser.trim() : undefined,
          smtp_app_password: useOwnGmail ? smtpAppPassword.trim() : undefined,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        setSendSuccess({
          message: `Test email logged (${data.item.delivery_mode}). Real founder was NOT contacted.`,
          previewUrl: data.item.preview_url || undefined,
        })
        await fetchOutreach()
      }
    } finally {
      setSending(false)
    }
  }

  const handleStatusChange = async (id: number, status: string) => {
    await fetch(`/api/outreach/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    await fetchOutreach()
  }

  const handleNotesBlur = async (id: number, notes: string) => {
    await fetch(`/api/outreach/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    })
  }

  const handleDeleteOutreach = async (id: number) => {
    await fetch(`/api/outreach/${id}`, { method: 'DELETE' })
    await fetchOutreach()
  }

  const sectors = useMemo(() => {
    const s = new Set(founders.map((f) => f.sector))
    return ['All', ...Array.from(s)]
  }, [founders])

  const filteredFounders = useMemo(() => {
    return founders.filter((f) => {
      const matchesSector = sectorFilter === 'All' || f.sector === sectorFilter
      const q = searchQuery.toLowerCase()
      const matchesQuery =
        !q ||
        f.founder_name.toLowerCase().includes(q) ||
        f.company.toLowerCase().includes(q) ||
        f.location.toLowerCase().includes(q) ||
        f.primary_connection.toLowerCase().includes(q) ||
        f.tech_stack.some((t) => t.toLowerCase().includes(q))
      return matchesSector && matchesQuery
    })
  }, [founders, sectorFilter, searchQuery])

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-900 text-white font-serif text-lg">
              F
            </div>
            <div>
              <span className="font-semibold tracking-tight text-gray-900">FoundersMap</span>
              <span className="ml-2 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-700">
                India Startups · Zero-API-Key
              </span>
            </div>
          </div>

          {/* 4-Step Workflow Pills */}
          <nav className="hidden md:flex items-center gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1">
            {[
              { id: 'background', label: '1. Background' },
              { id: 'people', label: `2. Founders (${founders.length || 35})` },
              { id: 'compose', label: '3. Review & Send' },
              { id: 'tracker', label: `4. Tracker (${outreachList.length})` },
            ].map((item) => {
              const active = step === item.id
              const disabled =
                (item.id === 'people' && founders.length === 0) ||
                (item.id === 'compose' && !selectedFounder)
              return (
                <button
                  key={item.id}
                  disabled={disabled}
                  onClick={() => setStep(item.id as Step)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? 'bg-white text-gray-900 shadow-sm border border-gray-200'
                      : disabled
                        ? 'text-gray-400 cursor-not-allowed'
                        : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          <div className="flex items-center gap-2 text-xs text-gray-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span className="hidden sm:inline">Safe Test-Send Mode</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* STEP 1: BACKGROUND */}
        {step === 'background' && (
          <div className="space-y-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-widest text-indigo-600">
                Step 1 · Add your background
              </p>
              <h1 className="mt-2 font-serif text-4xl tracking-tight text-gray-900 sm:text-5xl">
                Cold outreach for Indian startups, grounded in who you are.
              </h1>
              <p className="mt-3 text-base text-gray-600">
                Upload your PDF resume and answer 3 quick questions. Our local NLP engine extracts your facts,
                ranks 35 curated Indian startup founders by real overlap, and drafts zero-fluff emails.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-12">
              {/* Left: Inputs */}
              <div className="space-y-5 lg:col-span-7">
                {/* Resume Upload Card */}
                <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-sm font-semibold text-gray-900">
                      Hey, upload your resume (PDF / TXT) <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleExtractProfile(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Load Sample Resume
                    </button>
                  </div>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-200 bg-gray-50/60 px-6 py-7 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30">
                    <Upload className="h-6 w-6 text-gray-400 mb-2" />
                    <span className="text-sm font-medium text-gray-700">
                      {resumeFile ? resumeFile.name : 'Drag and drop or click to upload PDF (Required)'}
                    </span>
                    <span className="mt-1 text-xs text-gray-500">
                      Parsed locally with PyMuPDF · Max 5 MB · Zero external APIs
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null
                        setResumeFile(f)
                        setResumeError(null)
                      }}
                    />
                  </label>

                  {resumeError && (
                    <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {resumeError}
                    </p>
                  )}
                </div>

                {/* Conversational Questions */}
                <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-1.5">
                      Your name (optional - auto-detected from resume)
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Nikhil Jangid"
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-1.5">
                      Where did you grow up or go to college?
                    </label>
                    <input
                      type="text"
                      value={hometown}
                      onChange={(e) => setHometown(e.target.value)}
                      placeholder="e.g. Jaipur, Rajasthan"
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-1.5">
                      What do you spend real time on outside school or work?
                    </label>
                    <textarea
                      rows={3}
                      value={outsideWork}
                      onChange={(e) => setOutsideWork(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-1.5">
                      Target domains, tech stack, or interests (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={interests}
                      onChange={(e) => setInterests(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleExtractProfile(false)}
                      disabled={extracting || (!resumeFile && !profile)}
                      className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 transition disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <FileText className="h-4 w-4" />
                      {extracting ? 'Extracting...' : 'Preview Extracted Facts'}
                    </button>

                    <button
                      type="button"
                      onClick={handleFindFounders}
                      disabled={extracting || matching || (!resumeFile && !profile)}
                      className="inline-flex items-center gap-2 rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 transition shadow-sm disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {matching ? 'Ranking 35 Indian Startups...' : 'Find Matching Founders'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Mapped-style "What we read" panel */}
              <div className="lg:col-span-5">
                <div className="sticky top-24 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">What we read</h2>
                      <p className="text-xs text-gray-500">
                        Facts from your resume and answers show up here.
                      </p>
                    </div>
                    {profile && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                        Ready
                      </span>
                    )}
                  </div>

                  {!profile ? (
                    <div className="py-12 text-center text-sm text-gray-500">
                      Click <span className="font-medium text-gray-800">Load Sample Resume</span> or{' '}
                      <span className="font-medium text-gray-800">Preview Extracted Facts</span> to inspect
                      how your profile is parsed.
                    </div>
                  ) : (
                    <div className="mt-5 space-y-6">
                      <div>
                        <p className="font-mono text-[11px] uppercase tracking-wider text-gray-400 mb-3">
                          From your resume ({profile.source_filename})
                        </p>
                        <dl className="space-y-2.5 text-sm">
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Candidate</dt>
                            <dd className="font-medium text-gray-900 text-right">{profile.name}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">School</dt>
                            <dd className="font-medium text-gray-900 text-right">
                              {profile.from_resume.school}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Degree</dt>
                            <dd className="font-medium text-gray-900 text-right">
                              {profile.from_resume.degree}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Past Experience</dt>
                            <dd className="font-medium text-gray-900 text-right">
                              {profile.from_resume.past_companies.join(', ') || 'Projects & Open Source'}
                            </dd>
                          </div>
                        </dl>

                        <div className="mt-3">
                          <p className="text-xs text-gray-500 mb-1.5">Extracted Skills</p>
                          <div className="flex flex-wrap gap-1.5">
                            {profile.from_resume.skills.slice(0, 12).map((sk) => (
                              <span
                                key={sk}
                                className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-700"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-gray-100 pt-5">
                        <p className="font-mono text-[11px] uppercase tracking-wider text-gray-400 mb-3">
                          From your answers
                        </p>
                        <dl className="space-y-2.5 text-sm">
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Hometown</dt>
                            <dd className="font-medium text-gray-900 text-right">
                              {profile.from_answers.hometown}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-gray-500 mb-1">Outside Work</dt>
                            <dd className="text-gray-800 text-xs leading-relaxed">
                              {profile.from_answers.outside_work}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-gray-500 mb-1.5">Interests</dt>
                            <dd className="flex flex-wrap gap-1.5">
                              {profile.from_answers.interests.map((it) => (
                                <span
                                  key={it}
                                  className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                                >
                                  {it}
                                </span>
                              ))}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: FIND FOUNDERS */}
        {step === 'people' && (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-widest text-indigo-600">
                  Step 2 · Find the right people
                </p>
                <h1 className="mt-1 font-serif text-3xl text-gray-900">
                  {filteredFounders.length} Indian startup founders ranked for {profile?.name}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search founder, startup, city, stack..."
                    className="w-64 rounded-xl border border-gray-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {sectors.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50/70 text-xs font-medium uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-5 py-3.5">Rank</th>
                      <th className="px-5 py-3.5">Person</th>
                      <th className="px-5 py-3.5">Role & Startup</th>
                      <th className="px-5 py-3.5">Location</th>
                      <th className="px-5 py-3.5">Connection</th>
                      <th className="px-5 py-3.5">Fit</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredFounders.map((f) => (
                      <tr
                        key={f.id}
                        onClick={() => openFounderCompose(f)}
                        className="cursor-pointer transition hover:bg-indigo-50/40"
                      >
                        <td className="px-5 py-4 font-mono text-xs font-semibold text-gray-500">
                          #{f.rank}
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-semibold text-gray-900">{f.founder_name}</div>
                          <div className="text-xs text-gray-500">{f.education.school}</div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-gray-900">{f.company}</div>
                          <div className="text-xs text-gray-500">
                            {f.role} · {f.stage}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-gray-600">{f.location}</td>
                        <td className="px-5 py-4">
                          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                            {f.primary_connection}
                          </span>
                          <p className="mt-1 max-w-xs truncate text-xs text-gray-500">
                            {f.relevance_reason}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <span className="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md">
                            {f.match_score}%
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              openFounderCompose(f)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-900 hover:text-white transition"
                          >
                            Review & Email
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: REVIEW & SEND + PROFILE VIEW */}
        {step === 'compose' && selectedFounder && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep('people')}
                className="text-sm font-medium text-gray-600 hover:text-gray-900"
              >
                ← Back to Ranked Founders
              </button>
              <span className="font-mono text-xs text-gray-500">
                Rank #{selectedFounder.rank} · {selectedFounder.match_score}% Match
              </span>
            </div>

            <div className="grid gap-8 lg:grid-cols-12">
              {/* Left: Email Composer */}
              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">
                        Draft for {selectedFounder.founder_name}
                      </h2>
                      <p className="text-xs text-gray-500">
                        {selectedFounder.role} at {selectedFounder.company}
                      </p>
                    </div>

                    {/* Tone / Length Controls */}
                    <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1">
                      {(['default', 'shorter', 'technical', 'story'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => openFounderCompose(selectedFounder, st)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                            emailStyle === st
                              ? 'bg-white text-gray-900 shadow-sm'
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live DNS MX Verification Box */}
                  {verification && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-medium text-emerald-900">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span>
                            Inferred: <code className="font-mono">{verification.likely_email}</code>
                          </span>
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800 border border-emerald-200">
                          {verification.mx_provider} · {verification.confidence}
                        </span>
                      </div>
                      <div className="mt-1.5 text-emerald-800/80">
                        Candidates: {verification.candidates.join(' · ')}
                      </div>
                    </div>
                  )}

                  {generatingEmail ? (
                    <div className="py-12 text-center text-sm text-gray-500">
                      <RefreshCw className="mx-auto h-5 w-5 animate-spin text-indigo-600 mb-2" />
                      Synthesizing grounded email from shared facts...
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">
                          Subject
                        </label>
                        <input
                          type="text"
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                          className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">
                          Email Body (Editable)
                        </label>
                        <textarea
                          rows={10}
                          value={body}
                          onChange={(e) => setBody(e.target.value)}
                          className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm leading-relaxed text-gray-800 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-600">
                        <span className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-gray-500" />
                          Attachment: {profile?.source_filename || 'Resume.pdf'}
                        </span>
                        <span className="font-mono text-[11px] text-gray-500">
                          Common ground: {selectedFounder.primary_connection}
                        </span>
                      </div>

                      {/* Safe Test Send Bar */}
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                        <div className="flex items-start gap-2 text-xs text-amber-900">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                          <span>
                            <strong>Assignment Safety Lock:</strong> Real founders are never emailed.
                            By default, test sends go via <strong>Ethereal Free SMTP</strong> (gives a
                            live web inbox link + local <code>.eml</code>). Or toggle below to deliver
                            to your real Gmail inbox.
                          </span>
                        </div>

                        <label className="flex items-center gap-2 text-xs font-medium text-amber-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={useOwnGmail}
                            onChange={(e) => setUseOwnGmail(e.target.checked)}
                            className="rounded border-amber-400"
                          />
                          Deliver to my real Gmail inbox using Gmail App Password (never stored)
                        </label>

                        {useOwnGmail && (
                          <div className="grid gap-2 sm:grid-cols-2">
                            <input
                              type="email"
                              value={smtpUser}
                              onChange={(e) => setSmtpUser(e.target.value)}
                              placeholder="Sender Gmail (e.g. you@gmail.com)"
                              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                            />
                            <input
                              type="password"
                              value={smtpAppPassword}
                              onChange={(e) => setSmtpAppPassword(e.target.value)}
                              placeholder="16-char Gmail App Password"
                              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="email"
                            value={testRecipient}
                            onChange={(e) => setTestRecipient(e.target.value)}
                            placeholder="your-test-email@gmail.com"
                            className="flex-1 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleTestSend}
                            disabled={sending}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 transition"
                          >
                            <Send className="h-4 w-4" />
                            {sending ? 'Sending Test...' : 'Test Send to Myself'}
                          </button>
                          <a
                            href={`mailto:${encodeURIComponent(
                              testRecipient || profile?.email || ''
                            )}?subject=${encodeURIComponent('[TEST] ' + subject)}&body=${encodeURIComponent(
                              body
                            )}`}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 transition"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            Open in Mail App
                          </a>
                        </div>
                        {sendSuccess && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-emerald-900 bg-emerald-100/80 rounded-lg px-3 py-2">
                            <span>{sendSuccess.message}</span>
                            <div className="flex items-center gap-3">
                              {sendSuccess.previewUrl && (
                                <a
                                  href={sendSuccess.previewUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline font-semibold text-indigo-700"
                                >
                                  Open Ethereal Inbox ↗
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setStep('tracker')}
                                className="underline font-semibold"
                              >
                                View Tracker →
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Right: Founder Profile View (Mapped-style) */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-5">
                  <div className="border-b border-gray-100 pb-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-semibold text-gray-900">
                          {selectedFounder.founder_name}
                        </h3>
                        <p className="text-sm text-gray-600">
                          {selectedFounder.role} · {selectedFounder.company}
                        </p>
                      </div>
                      <a
                        href={selectedFounder.website}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        <Globe className="h-3.5 w-3.5" />
                        Site
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {selectedFounder.location}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" />
                        {selectedFounder.stage}
                      </span>
                    </div>

                    {/* Shared Connection Pills */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {selectedFounder.shared_connections.map((conn) => (
                        <span
                          key={conn}
                          className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                        >
                          {conn}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Why work here */}
                  <div className="rounded-xl bg-gray-50 p-3.5 border border-gray-100">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-gray-400 mb-1">
                      Why work at {selectedFounder.company}
                    </p>
                    <p className="text-xs leading-relaxed text-gray-700">
                      {selectedFounder.why_work_here}
                    </p>
                    <p className="mt-2 text-xs text-indigo-700 font-medium">
                      Recent signal: {selectedFounder.recent_signal}
                    </p>
                  </div>

                  {/* Experience */}
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-3">
                      Experience
                    </h4>
                    <div className="space-y-3">
                      {selectedFounder.experience.map((exp, i) => (
                        <div key={i} className="border-l-2 border-gray-200 pl-3">
                          <div className="text-sm font-semibold text-gray-900">{exp.role}</div>
                          <div className="text-xs text-gray-500">
                            {exp.company} · {exp.period}
                          </div>
                          <p className="mt-1 text-xs text-gray-600 leading-relaxed">
                            {exp.highlight}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Education */}
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                      Education
                    </h4>
                    <div className="text-sm font-medium text-gray-900">
                      {selectedFounder.education.school}
                    </div>
                    <div className="text-xs text-gray-500">
                      {selectedFounder.education.degree} ({selectedFounder.education.period})
                    </div>
                  </div>

                  {/* Tech Stack */}
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                      Startup Stack
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedFounder.tech_stack.map((tech) => {
                        const isMatch = selectedFounder.matched_skills.includes(tech)
                        return (
                          <span
                            key={tech}
                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                              isMatch
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-gray-100 text-gray-700'
                            }`}
                          >
                            {tech}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: OUTREACH TRACKER */}
        {step === 'tracker' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <p className="font-mono text-xs uppercase tracking-widest text-indigo-600">
                  Step 4 · Track outreach
                </p>
                <h1 className="mt-1 font-serif text-3xl text-gray-900">
                  Outreach Pipeline
                </h1>
                <p className="text-sm text-gray-600">
                  Track who was contacted (via safe test-send), update reply statuses, and log follow-ups.
                </p>
              </div>
              {founders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStep('people')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
                >
                  <UserCheck className="h-4 w-4" />
                  Browse Founders
                </button>
              )}
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: 'Total Logged', value: outreachList.length },
                {
                  label: 'Test Sent',
                  value: outreachList.filter((i) => i.status === 'Test Sent').length,
                },
                {
                  label: 'Replied',
                  value: outreachList.filter((i) => i.status === 'Replied').length,
                },
                {
                  label: 'Follow-up Due',
                  value: outreachList.filter((i) => i.status === 'Follow-up Due').length,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                  <p className="text-xs text-gray-500">{stat.label}</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-gray-900">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Table */}
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              {outreachList.length === 0 ? (
                <div className="py-16 text-center text-sm text-gray-500">
                  <Mail className="mx-auto h-7 w-7 text-gray-300 mb-2" />
                  No outreach logged yet. Pick a founder and click{' '}
                  <span className="font-medium text-gray-800">Test Send to Myself</span>.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {outreachList.map((item) => (
                    <div key={item.id} className="p-5 hover:bg-gray-50/50 transition">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-gray-900">
                              {item.founder_name}
                            </span>
                            <span className="text-xs text-gray-500">
                              · {item.role} @ {item.company}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-gray-500">
                            Intended: <code className="font-mono">{item.inferred_email}</code> · Test
                            sent to: <code className="font-mono">{item.test_recipient}</code>
                          </div>
                          <div className="mt-1 text-xs font-medium text-gray-700">
                            Subject: {item.subject}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <select
                            value={item.status}
                            onChange={(e) => handleStatusChange(item.id, e.target.value)}
                            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800"
                          >
                            <option value="Test Sent">Test Sent</option>
                            <option value="Follow-up Due">Follow-up Due</option>
                            <option value="Replied">Replied</option>
                            <option value="Interviewing">Interviewing</option>
                            <option value="Archived">Archived</option>
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOutreachId(
                                expandedOutreachId === item.id ? null : item.id
                              )
                            }
                            className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
                          >
                            {expandedOutreachId === item.id ? 'Hide Email' : 'View Email'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteOutreach(item.id)}
                            className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {expandedOutreachId === item.id && (
                        <div className="mt-4 space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-gray-500">
                            <span>Delivery: {item.delivery_mode}</span>
                            <div className="flex items-center gap-3">
                              {item.preview_url && (
                                <a
                                  href={item.preview_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-indigo-700 underline font-semibold"
                                >
                                  Open Ethereal Inbox ↗
                                </a>
                              )}
                              <a
                                href={`/api/outreach/${item.id}/eml`}
                                className="text-gray-700 underline font-medium"
                              >
                                Download .eml
                              </a>
                            </div>
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800 leading-relaxed">
                            {item.body}
                          </pre>
                          <div>
                            <label className="block text-[11px] font-medium text-gray-500 mb-1">
                              Follow-up Notes
                            </label>
                            <input
                              type="text"
                              defaultValue={item.notes}
                              onBlur={(e) => handleNotesBlur(item.id, e.target.value)}
                              placeholder="Add a note (auto-saves on blur)..."
                              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
