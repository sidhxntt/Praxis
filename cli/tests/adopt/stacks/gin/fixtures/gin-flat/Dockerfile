FROM golang:1.27-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -o /toolshed ./cmd/server

FROM alpine:3.22
COPY --from=build /toolshed /usr/local/bin/toolshed
EXPOSE 9000
CMD ["toolshed"]
