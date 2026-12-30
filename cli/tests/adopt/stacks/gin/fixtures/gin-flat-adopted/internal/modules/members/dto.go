package members

type credentials struct {
	Name string `json:"name" binding:"required,max=40"`
	Pin  string `json:"pin" binding:"required,min=6"`
}

// Member is a member, as the API returns it.
type Member struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

// @praxis:dto
