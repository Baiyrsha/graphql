// Один запрос демонстрирует все три типа выборки из задания:
// 1. обычная выборка — user { ... };
// 2. вложенная — transaction/result -> object { ... };
// 3. аргументы + переменные — where, order_by, limit.
//
// JWT автоматически ограничивает данные текущим пользователем, но фильтры
// по типу транзакций всё равно нужны, чтобы не тянуть лишние записи.
export const PROFILE_QUERY = `
  query ProfileData($transactionTypes: [String!]!, $resultLimit: Int!) {
    user {
      id
      login
    }

    transactions: transaction(
      where: { type: { _in: $transactionTypes } }
      order_by: { createdAt: asc }
    ) {
      id
      type
      amount
      createdAt
      path
      object {
        id
        name
        type
      }
    }

    results: result(
      order_by: { createdAt: desc }
      limit: $resultLimit
    ) {
      id
      grade
      type
      createdAt
      path
      object {
        id
        name
        type
      }
    }
  }
`;
