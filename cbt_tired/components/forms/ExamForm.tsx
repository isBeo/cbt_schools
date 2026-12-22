"use client"

import { submitExam } from "@/app/actions/exam"
import { useRouter } from "next/navigation"
import { useState, useEffect, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"

type ExamWithQuestions = {
  id: number
  title: string
  questions: {
    id: number
    questionText: string
    options: {
      id: number
      optionText: string
    }[]
  }[]
}

type ExamFormProps = {
  exam: ExamWithQuestions
  duration: number
  attemptId: number
  expiresAt: string
}

export function ExamForm({
  exam,
  duration,
  attemptId,
  expiresAt,
}: ExamFormProps) {
  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [answersLoaded, setAnswersLoaded] = useState(false)
  const [timeLeft, setTimeLeft] = useState(duration * 60)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [timeAnnouncement, setTimeAnnouncement] = useState("")

  const router = useRouter()

  const submittingRef = useRef(false)
  const autoSubmitRetryCount = useRef(0)

  const storageKey = `exam-answers-${attemptId}`
  const question = exam.questions[currentQuestion]
  const answeredCount = Object.keys(answers).length
  const formattedTime = `${Math.floor(timeLeft / 60)}:${(timeLeft % 60)
    .toString()
    .padStart(2, "0")}`

  useEffect(() => {
    try {
      const savedAnswers = localStorage.getItem(storageKey)

      if (savedAnswers) {
        const parsed = JSON.parse(savedAnswers)

        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const validAnswers: Record<number, number> = {}

          for (const [questionId, optionId] of Object.entries(parsed)) {
            const q = exam.questions.find(
              (item) => item.id === Number(questionId)
            )

            if (
              q &&
              q.options.some((option) => option.id === Number(optionId))
            ) {
              validAnswers[q.id] = Number(optionId)
            }
          }

          setAnswers(validAnswers)
        }
      }
    } catch {
      console.error("Could not restore saved exam answers.")
    } finally {
      setAnswersLoaded(true)
    }
  }, [storageKey, exam.questions])

  useEffect(() => {
    if (!answersLoaded) return

    try {
      localStorage.setItem(storageKey, JSON.stringify(answers))
    } catch {
      setError("Your browser could not save your answers locally.")
    }
  }, [answers, answersLoaded, storageKey])

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return

    submittingRef.current = true
    setIsSubmitting(true)
    setError("")

    try {
      const result = await submitExam({
        examId: exam.id,
        attemptId,
        answers,
      })

      if (result.success) {
        try {
          localStorage.removeItem(storageKey)
        } catch {
          console.error("Could not clear saved exam answers.")
        }

        router.push(`/result/${result.attemptId}`)
        return
      }

      throw new Error("Unable to submit your exam. Please try again.")
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to submit your exam. Please try again."
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }, [exam.id, attemptId, answers, router, storageKey])

  function handleManualSubmit() {
    if (
      window.confirm(
        "Are you sure you want to submit your exam? You may not be able to change your answers afterward."
      )
    ) {
      void handleSubmit()
    }
  }

  useEffect(() => {
    if (isSubmitting) return

    const updateTimeLeft = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000)
      )

      setTimeLeft(remaining)
    }

    updateTimeLeft()

    const timer = setInterval(updateTimeLeft, 1000)

    return () => clearInterval(timer)
  }, [expiresAt, isSubmitting])

  useEffect(() => {
    if (timeLeft === 300) setTimeAnnouncement("Five minutes remaining.")
    if (timeLeft === 60) setTimeAnnouncement("One minute remaining.")
    if (timeLeft === 30) setTimeAnnouncement("Thirty seconds remaining.")
    if (timeLeft === 0) setTimeAnnouncement("Time is up. Your exam is being submitted.")
  }, [timeLeft])

  useEffect(() => {
    if (
      timeLeft !== 0 ||
      isSubmitting ||
      !answersLoaded ||
      autoSubmitRetryCount.current >= 3
    ) {
      return
    }

    const retryTimer = setTimeout(() => {
      if (!submittingRef.current) {
        autoSubmitRetryCount.current += 1
        void handleSubmit()
      }
    }, 1500)

    return () => clearTimeout(retryTimer)
  }, [timeLeft, isSubmitting, answersLoaded, handleSubmit])

  if (!question) {
    return <div className="p-6" role="status">No questions have been added to this exam.</div>
  }

  if (!answersLoaded) {
    return <div className="p-6" role="status">Restoring your saved answers...</div>
  }

  return (
    <div className="exam-accessible space-y-6">
      <div>
        <h1 className="mb-3 text-2xl font-bold">{exam.title}</h1>

        <p
          className="rounded bg-red-600 px-4 py-3 text-center text-xl font-bold text-white"
          aria-label={`Time remaining: ${formattedTime}`}
        >
          <span aria-hidden="true">{formattedTime}</span>
          <span className="sr-only">Time remaining: {formattedTime}</span>
        </p>

        <p className="mt-2 text-sm text-muted-foreground">
          Question {currentQuestion + 1} of {exam.questions.length}. Answered {answeredCount} of {exam.questions.length}.
        </p>
        <progress
          className="mt-2 h-2 w-full"
          value={answeredCount}
          max={exam.questions.length}
          aria-label="Exam questions answered"
        />
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {timeAnnouncement}
        </div>
      </div>

      {error && (
        <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {timeLeft === 0 && (
        <p className="text-sm font-medium text-red-600" role="status">
          Time is up. Your exam is being submitted. If submission fails, use the
          submit button to retry.
        </p>
      )}

      <section className="rounded-lg border p-4 sm:p-6" aria-labelledby="current-question">
        <h2 id="current-question" className="mb-6 text-lg font-semibold">
          Question {currentQuestion + 1}: {question.questionText}
        </h2>

        <fieldset disabled={isSubmitting || timeLeft === 0} className="space-y-3">
          <legend className="sr-only">
            Select one answer for question {currentQuestion + 1}
          </legend>
          {question.options.map((option) => (
            <label
              key={option.id}
              data-exam-option
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded border p-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"
            >
              <input
                type="radio"
                name={`question-${question.id}`}
                checked={answers[question.id] === option.id}
                onChange={() =>
                  setAnswers((previous) => ({
                    ...previous,
                    [question.id]: option.id,
                  }))
                }
                className="size-4 shrink-0 accent-primary"
              />
              <span>{option.optionText}</span>
            </label>
          ))}
        </fieldset>
      </section>

      <div className="flex flex-wrap justify-between gap-3">
        <Button
          type="button"
          disabled={currentQuestion === 0 || isSubmitting || timeLeft === 0}
          onClick={() => setCurrentQuestion((previous) => previous - 1)}
        >
          Previous question
        </Button>

        {currentQuestion < exam.questions.length - 1 ? (
          <Button
            type="button"
            disabled={isSubmitting || timeLeft === 0}
            onClick={() => setCurrentQuestion((previous) => previous + 1)}
          >
            Next question
          </Button>
        ) : (
          <Button type="button" onClick={handleManualSubmit} disabled={isSubmitting}>
            {isSubmitting ? "Submitting..." : "Submit exam"}
          </Button>
        )}
      </div>

      <nav className="rounded-lg border p-4" aria-label="Exam question navigation">
        <h3 className="mb-4 font-semibold">Question palette</h3>

        <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
          {exam.questions.map((q, index) => {
            const current = index === currentQuestion
            const answered = answers[q.id] !== undefined

            return (
              <button
                key={q.id}
                type="button"
                data-question-nav
                disabled={isSubmitting || timeLeft === 0}
                onClick={() => setCurrentQuestion(index)}
                aria-current={current ? "step" : undefined}
                aria-label={`Question ${index + 1}, ${current ? "current" : answered ? "answered" : "not answered"}`}
                className={`min-h-11 min-w-11 rounded border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  current
                    ? "border-primary bg-primary text-primary-foreground"
                    : answered
                      ? "border-success bg-success/15 text-foreground"
                      : "border-border bg-muted text-foreground"
                }`}
              >
                {index + 1}
              </button>
            )
          })}
        </div>

        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 rounded-sm border-2 border-primary bg-primary" />
            Current question
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 rounded-sm border border-success bg-success/20" />
            Answered
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 rounded-sm border bg-muted" />
            Not answered
          </li>
        </ul>
      </nav>

      <Button
        type="button"
        onClick={handleManualSubmit}
        disabled={isSubmitting}
        className="min-h-11 w-full"
      >
        {isSubmitting ? "Submitting..." : "Submit exam"}
      </Button>
    </div>
  )
}
