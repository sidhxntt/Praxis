package tools

import "time"

type newTool struct {
	Title    string `json:"title" binding:"required,max=80"`
	DailyFee int    `json:"dailyFee" binding:"min=0,max=5000"`
}

// Tool is a tool, as the API returns it.
type Tool struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	DailyFee  int       `json:"dailyFee"`
	Lent      bool      `json:"lent"`
	CreatedAt time.Time `json:"createdAt"`
}

// @praxis:dto
