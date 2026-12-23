"use client";

import type {
  CohortOption,
  StudentIdentity,
} from "@/lib/assessment/identity";

type Props = {
  cohorts: CohortOption[];
  value: StudentIdentity;
  onChange: (value: StudentIdentity) => void;
};

export default function StudentSelector({
  cohorts,
  value,
  onChange,
}: Props) {
  return (
    <div className="caution-form-grid">
      <label>
        교육기수
        <select
          value={value.cohortId}
          onChange={(event) =>
            onChange({
              ...value,
              cohortId: event.target.value,
            })
          }
        >
          <option value="">교육기수 선택</option>

          {cohorts.map((cohort) => (
            <option key={cohort.id} value={cohort.id}>
              {cohort.label}
            </option>
          ))}
        </select>
      </label>

      <label>
        교육생번호
        <input
          value={value.studentNumber}
          onChange={(event) =>
            onChange({
              ...value,
              studentNumber: event.target.value,
            })
          }
          placeholder="예: 007"
          autoComplete="off"
        />
      </label>
    </div>
  );
}