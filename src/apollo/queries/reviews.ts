import { gql } from "@apollo/client";

// 🔹 Query: Fetch paginated reviews
export const GET_REVIEWS = gql`
  query GetReviews($page: Int!, $limit: Int!, $userId: String, $author: String) {
    reviews(page: $page, limit: $limit, userId: $userId, author: $author) {
      reviews {
        body
        rating
        createdAt
        author {
          name
          email
          image
        }
        userId {
          name
          email
          image
        }
      }
      totalPages
      totalReviews
      averageRating
    }
  }
`;

// 🔹 Mutation: Create a review
export const CREATE_REVIEW = gql`
  mutation CreateReview($body: String!, $rating: Int!, $userId: String!, $author: String!) {
    createReview(body: $body, rating: $rating, userId: $userId, author: $author) {
      body
      rating
      createdAt
      author {
        name
        image
      }
      userId {
        name
        image
      }
    }
  }
`;

// 🔹 Mutation: Remove a review
export const REMOVE_REVIEW = gql`
  mutation RemoveReview($id: ID!) {
    removeReview(id: $id) {
      _id
      body
      rating
    }
  }
`;
