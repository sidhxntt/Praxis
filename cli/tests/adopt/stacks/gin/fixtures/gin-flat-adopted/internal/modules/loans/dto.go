package loans

import "time"

// Loan is a loan, as the API returns it.
type Loan struct {
	ID         string     `json:"id"`
	ToolID     string     `json:"toolId"`
	MemberID   string     `json:"memberId"`
	DueAt      time.Time  `json:"dueAt"`
	ReturnedAt *time.Time `json:"returnedAt"`
	LateFee    int        `json:"lateFee"`
	CreatedAt  time.Time  `json:"createdAt"`
}

// Ended is what giving a tool back tells.
type Ended struct {
	ID         string
	ReturnedAt time.Time
	LateFee    int
}

// @praxis:dto
