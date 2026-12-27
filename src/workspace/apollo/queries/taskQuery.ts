import { gql } from "@apollo/client"

// The tasks API pages its results; ask for enough that no task is hidden (it was 100, and Institute has 145).
export const TASKS_FETCH_LIMIT = 1000

export const GET_TASKS = gql`
  query tasks($orgId: ID!, $page: Int!, $limit: Int!, $opportunityId: ID){
    tasks(orgId: $orgId, page: $page, limit: $limit, opportunityId: $opportunityId){
     tasks {
      _id
      opportunityId
      name
      instruction
      dueDate
      lock
      dueTime
      status
      priority
      actions
      comments {
        _id
        authorId
        authorName
        authorImage
        content
        targetType
        subtaskIndex
        descriptionIndex
        attachment {
          url
          type
        }
        replies {
          _id
          authorId
          authorName
          authorImage
          content
          attachment {
            url
            type
          }
          createdAt
          updatedAt
        }
        createdAt
        updatedAt
      }
      createdAt
      updatedAt
      asset {
        url
        type
      }
      author {
        _id
        name
        email
        image
        description
      }
      prof {
        _id
        name
        email
        image
        description
      }
      assigne {
        _id
        name
        email
        image
        description
      }
      images
      subtasks {
        title
        priority
        actions
        images
        attachment {
          url
          type
        }
        description {
          title
          priority
          actions
          done
          images
          attachment {
            url
            type
          }
        }
      }
      }
    }
  }
`

export const NEW_TASK = gql`
  mutation CreateTask($createTaskInput: CreateTaskInput!) {
    createTask(createTaskInput: $createTaskInput) {
      _id
      opportunityId
      name
      dueDate
      dueTime
      instruction
      priority
      actions
      images
      asset {
        url
        type
      }
      subtasks {
        title
        priority
        actions
        images
        attachment {
          url
          type
        }
        description {
          title
          priority
          actions
          images
          attachment {
            url
            type
          }
          done
        }
      }
      status
      lock
      createdAt
    }
  }
`

export const UPDATE_TASK = gql`
  mutation updateTask($updateTaskInput: UpdateTaskInput!){
    updateTask(updateTaskInput: $updateTaskInput){
      name
      dueDate
      instruction
      dueTime
      priority
      actions
      subtasks {
        title
        priority
        actions
        description {
          title
          priority
          actions
          done
        }
      }
    }
  } 
`

export const REMOVE_TASK = gql`
  mutation removeTask($id: ID!){
    removeTask(id: $id){
      name
      dueDate
      instruction
      dueTime
    }
  } 
`

export const TOGGLE_SUBTASK_DONE = gql`
  mutation ToggleSubtaskDone($taskId: ID!, $subtaskIndex: Int!, $descriptionIndex: Int!) {
    toggleSubtaskDone(taskId: $taskId, subtaskIndex: $subtaskIndex, descriptionIndex: $descriptionIndex) {
      _id
      name
      status
      dueDate
      dueTime
      priority
      actions
      subtasks {
        title
        priority
        actions
        images
        attachment {
          url
          type
        }
        description {
          title
          priority
          actions
          done
          images
          attachment {
            url
            type
          }
        }
      }
    }
  }
`

export const ADD_TASK_COMMENT = gql`
  mutation AddTaskComment($input: AddTaskCommentInput!) {
    addTaskComment(input: $input) {
      _id
      comments {
        _id
        authorId
        authorName
        authorImage
        content
        targetType
        subtaskIndex
        descriptionIndex
        attachment {
          url
          type
        }
        replies {
          _id
          authorId
          authorName
          authorImage
          content
          attachment {
            url
            type
          }
          createdAt
          updatedAt
        }
        createdAt
        updatedAt
      }
      updatedAt
    }
  }
`

export const REPLY_TASK_COMMENT = gql`
  mutation ReplyTaskComment($input: ReplyTaskCommentInput!) {
    replyTaskComment(input: $input) {
      _id
      comments {
        _id
        authorId
        authorName
        authorImage
        content
        targetType
        subtaskIndex
        descriptionIndex
        attachment {
          url
          type
        }
        replies {
          _id
          authorId
          authorName
          authorImage
          content
          attachment {
            url
            type
          }
          createdAt
          updatedAt
        }
        createdAt
        updatedAt
      }
      updatedAt
    }
  }
`


