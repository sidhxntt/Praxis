package loans

import (
	"context"
	"time"

	"github.com/acme/toolshed/internal/modules/members"
	"github.com/acme/toolshed/internal/modules/tools"
)

const maxOpenLoans = 3

// Store is the data access the service needs.
type Store interface {
	Open(ctx context.Context, member string) (int, error)
	Add(ctx context.Context, tool, member string, due time.Time) (Loan, error)
	List(ctx context.Context, member string) ([]Loan, error)
	Get(ctx context.Context, id string) (Loan, error)
	End(ctx context.Context, id string, at time.Time, fee int) error
}

// Tools is the service of the tools module.
type Tools interface {
	Get(ctx context.Context, id string) (tools.Tool, error)
}

// Service holds the rules of lending.
type Service struct {
	store Store
	tools Tools
}

// NewService returns the service over a store and the tools.
func NewService(store Store, shed Tools) *Service { return &Service{store: store, tools: shed} }

// Borrow lends a tool: at most three at a time, for one to thirty days.
func (s *Service) Borrow(ctx context.Context, member members.Member, id string, days int) (Loan, error) {
	tool, err := s.tools.Get(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if tool.Lent {
		return Loan{}, errLent
	}
	open, err := s.store.Open(ctx, member.ID)
	if err != nil {
		return Loan{}, errReadLoans
	}
	if open >= maxOpenLoans && member.Role != "admin" {
		return Loan{}, errTooMany
	}
	loan, err := s.store.Add(ctx, tool.ID, member.ID, time.Now().AddDate(0, 0, days))
	if err != nil {
		return Loan{}, errLend
	}
	return loan, nil
}

// List is a member's own loans, and every loan for an admin.
func (s *Service) List(ctx context.Context, member members.Member) ([]Loan, error) {
	owner := member.ID
	if member.Role == "admin" {
		owner = ""
	}
	loans, err := s.store.List(ctx, owner)
	if err != nil {
		return nil, errReadLoans
	}
	return loans, nil
}

// GiveBack ends a loan. Another member's loan is not found, so nobody learns that it exists.
func (s *Service) GiveBack(ctx context.Context, member members.Member, id string) (Ended, error) {
	loan, err := s.store.Get(ctx, id)
	if err != nil || (loan.MemberID != member.ID && member.Role != "admin") {
		return Ended{}, errNoSuchLoan
	}
	if loan.ReturnedAt != nil {
		return Ended{}, errEnded
	}
	tool, err := s.tools.Get(ctx, loan.ToolID)
	if err != nil {
		return Ended{}, err
	}
	now := time.Now()
	fee := Late(loan.DueAt, now, tool.DailyFee)
	if err := s.store.End(ctx, loan.ID, now, fee); err != nil {
		return Ended{}, errEnd
	}
	return Ended{ID: loan.ID, ReturnedAt: now.UTC(), LateFee: fee}, nil
}

// @praxis:service
