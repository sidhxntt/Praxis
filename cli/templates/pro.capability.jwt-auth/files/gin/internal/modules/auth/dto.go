package auth

// credentials is the body of register and login.
type credentials struct {
	Email    string `json:"email" binding:"required,email,max=254"`
	Password string `json:"password" binding:"required,min=8,max=128"`
}

type refreshRequest struct {
	Refresh string `json:"refresh" binding:"required,max=4096"`
}

type userResponse struct {
	ID    string `json:"id"`
	Email string `json:"email"`
}

type sessionResponse struct {
	User    userResponse `json:"user"`
	Token   string       `json:"token"`
	Refresh string       `json:"refresh"`
}

type pairResponse struct {
	Access  string `json:"access"`
	Refresh string `json:"refresh"`
}

type meResponse struct {
	User userResponse `json:"user"`
}

func toSession(session Session) sessionResponse {
	return sessionResponse{User: userResponse(session.User), Token: session.Pair.Access, Refresh: session.Pair.Refresh}
}
